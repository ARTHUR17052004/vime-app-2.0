const prisma = require('../config/prisma');
const { paraDataOuNull } = require('../utils/data');
const { validarCpf } = require('../utils/cpf');
const { validarTelefone } = require('../utils/validadores');
const { filtroInquilino } = require('../utils/escopoLocador');
const contratoService = require('./contratoService');
const campoObrigatorioService = require('./campoObrigatorioService');
const auditoriaService = require('./auditoriaService');
const logService = require('./logService');
const { kitnetAindaOcupada, gerarVistoriaDeEntrega } = require('../utils/kitnetOcupacao');
const { diffCampos } = require('../utils/diffCampos');

const CAMPOS_INQUILINO = {
  nome: 'nome',
  cpf: 'CPF',
  email: 'email',
  telefone: 'telefone',
  kitnetId: 'kitnet',
  ativo: 'ativo',
};

const sanitizar = (dados) => {

  // Nome sempre em caixa alta -- sem isso dava pra cadastrar com
  // qualquer capitalização dependendo de quem digitou, e nome em
  // minúscula destoava do resto da lista de inquilinos.
  if (dados.nome !== undefined && dados.nome !== null) {
    dados.nome = dados.nome.trim().toUpperCase();

    // Clicksign recusa gerar o envelope de assinatura pra inquilino
    // cadastrado só com um nome ("Nome Completo: utilize nome e
    // sobrenome") -- sem essa trava aqui, o cadastro passava normal e
    // só falhava (silenciosamente, log de erro) na hora de assinar o
    // contrato. Achado em log de produção em 28/12/2026.
    if (dados.nome && dados.nome.split(/\s+/).filter(Boolean).length < 2) {
      throw new Error('Informe nome e sobrenome completos.');
    }
  }

  if (dados.cpf) {
    if (!validarCpf(dados.cpf)) {
      throw new Error('CPF inválido.');
    }
  }

  if (dados.telefone && !validarTelefone(dados.telefone)) {
    throw new Error('Telefone inválido.');
  }

  if (dados.telefoneEmergencia && !validarTelefone(dados.telefoneEmergencia)) {
    throw new Error('Telefone de Emergência inválido.');
  }

  if (dados.dataNascimento !== undefined) dados.dataNascimento = paraDataOuNull(dados.dataNascimento);
  if (dados.dataFimContrato !== undefined) dados.dataFimContrato = paraDataOuNull(dados.dataFimContrato);

  if (dados.dataInicioContrato !== undefined) {
    if (!dados.dataInicioContrato) {
      throw new Error('Data de início do contrato é obrigatória.');
    }
    dados.dataInicioContrato = new Date(dados.dataInicioContrato);
  }

  if (dados.prazoContrato !== undefined && dados.prazoContrato !== "") {
    dados.prazoContrato = Number(dados.prazoContrato);
  } else {
    dados.prazoContrato = null;
  }

  if (dados.valorCaucao !== undefined && dados.valorCaucao !== "") {
    dados.valorCaucao = Number(dados.valorCaucao);
  } else {
    dados.valorCaucao = null;
  }

  if (dados.valorDeducao !== undefined && dados.valorDeducao !== "") {
    dados.valorDeducao = Number(dados.valorDeducao);
  } else {
    dados.valorDeducao = null;
  }

  delete dados.id;
  delete dados.createdAt;
  delete dados.updatedAt;
  delete dados.kitnetNome;
  delete dados.unidadeNome;
  delete dados.kitnet;
  delete dados.contratos;

  return dados;

};

// Status "ATIVO"/"PENDENTE" = contrato em vigor agora -- mesmo critério
// usado em contratoService.criar() pra achar o contrato corrente de um
// inquilino. diaVencimento vem daqui (editável por contrato, ver
// ContratoEditarModal) -- não do dia da Unidade nem de
// Inquilino.dataInicioContrato, que são só fallback pra inquilino sem
// Contrato cadastrado (dado legado anterior ao model Contrato).
const CONTRATO_EM_VIGOR = { status: { in: ["ATIVO", "PENDENTE"] } };

const listar = (usuario) => {
  return prisma.inquilino.findMany({
    where: filtroInquilino(usuario),
    include: {
      kitnet: {
        include: {
          unidade: true
        }
      },
      contratos: {
        where: CONTRATO_EM_VIGOR,
        select: { diaVencimento: true },
        take: 1
      }
    },
    orderBy: {
      createdAt: 'desc'
    }
  });
};

const buscarPorId = async (id, usuario) => {

  const inquilino = await prisma.inquilino.findUnique({
    where: { id },
    include: {
      kitnet: {
        include: {
          unidade: true
        }
      },
      contratos: {
        where: CONTRATO_EM_VIGOR,
        select: { diaVencimento: true },
        take: 1
      }
    }
  });

  if (usuario?.locadorId && inquilino && inquilino.kitnet?.unidade?.locadorId !== usuario.locadorId) {
    return null;
  }

  return inquilino;

};

// Trava a kitnet pra um inquilino ativo por vez -- sem isso dava pra
// cadastrar/mudar um inquilino pra uma kitnet que já tinha outro morando,
// e o sistema achava que estava tudo normal (foi o que aconteceu na ARA:
// duas pessoas acabaram em "kitnet 15" por falta dessa trava).
const validarKitnetLivre = async (kitnetId, { ignorarInquilinoId } = {}) => {

  const outro = await prisma.inquilino.findFirst({
    where: {
      kitnetId,
      ativo: true,
      ...(ignorarInquilinoId ? { id: { not: ignorarInquilinoId } } : {}),
    },
  });

  if (outro) {
    throw new Error(
      `Essa kitnet já está ocupada por ${outro.nome}. Não é possível cadastrar dois inquilinos na mesma kitnet -- encerre/transfira o inquilino atual antes de colocar outro.`
    );
  }

};

// Mesma pessoa (mesmo CPF) cadastrada duas vezes como inquilino ativo --
// trava GLOBAL no sistema inteiro (não só dentro do mesmo locador).
// Antes disso era escopado por locador (achava que dois locadores podiam
// legitimamente ter cada um seu próprio inquilino com o mesmo CPF), mas
// o incidente de 11-12/2026 (boleto do DIHAN com CPF do RENATO gravado
// errado direto na Asaas) mostrou que vale mais travar geral e, se um dia
// aparecer um caso legítimo de CPF repetido entre locadores, resolver
// na mão -- do que deixar passar um erro de cadastro como esse de novo.
const validarCpfUnico = async (cpf, kitnetId, { ignorarInquilinoId } = {}) => {

  if (!cpf) return;

  const duplicado = await prisma.inquilino.findFirst({
    where: {
      cpf,
      ativo: true,
      ...(ignorarInquilinoId ? { id: { not: ignorarInquilinoId } } : {}),
    },
  });

  if (duplicado) {
    throw new Error(
      `Já existe um inquilino ativo cadastrado com esse CPF: ${duplicado.nome}. Não é possível cadastrar o mesmo cliente duas vezes.`
    );
  }

};

const criar = async (dados, autor = null) => {

  const gerarContratoAutomatico = dados.gerarContratoAutomatico === true;
  delete dados.gerarContratoAutomatico;

  dados = sanitizar(dados);

  await campoObrigatorioService.validar('inquilino', dados);

  if (dados.ativo !== false) {
    await validarKitnetLivre(dados.kitnetId);
    await validarCpfUnico(dados.cpf, dados.kitnetId);
  }

  const inquilino = await prisma.inquilino.create({
    data: dados
  });

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "INQUILINOS",
    registroId: inquilino.id,
    acao: "CRIAR",
    valorAnterior: null,
    valorNovo: inquilino
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "INQUILINOS",
    acao: "CRIAR",
    descricao: `Inquilino "${inquilino.nome}" cadastrado por ${autor?.nome || "Sistema"}.`
  });

  await prisma.kitnet.update({
    where: {
      id: dados.kitnetId
    },
    data: {
      ocupada: true,
      status: 'OCUPADA'
    }
  });

  let avisoContrato = null;
  let contratoId = null;

  if (gerarContratoAutomatico) {

    try {

      const kitnet = await prisma.kitnet.findUnique({
        where: { id: inquilino.kitnetId }
      });

      const unidade = kitnet
        ? await prisma.unidade.findUnique({ where: { id: kitnet.unidadeId } })
        : null;

      if (!unidade || !unidade.locadorId) {

        avisoContrato =
          'Inquilino cadastrado, mas o contrato automático não foi gerado: a unidade não tem um locador vinculado.';

      } else {

        const dataInicio = new Date(inquilino.dataInicioContrato);

        const contrato = await contratoService.criar({
          locadorId: unidade.locadorId,
          unidadeId: unidade.id,
          kitnetId: kitnet.id,
          inquilinoId: inquilino.id,
          dataInicio: inquilino.dataInicioContrato,
          dataFim: inquilino.dataFimContrato || undefined,
          valorAluguel: kitnet.aluguel,
          // Regra única a partir de 27/11/2026 (pedido do usuário):
          // vencimento é SEMPRE o dia do mês da Data de Início do
          // contrato, de nenhum outro lugar (nem kitnet, nem
          // Residência) -- tentativas anteriores com fallback pra
          // kitnet/Residência geraram confusão e um bug de vencimento
          // errado.
          // getUTCDate(), não getDate(): dataInicioContrato é salvo como
          // meia-noite UTC (ex.: "2026-12-17T00:00:00.000Z"), e o
          // servidor roda em America/Sao_Paulo (UTC-3) -- .getDate() lia
          // isso como 16 (21h do dia anterior em horário local), sempre
          // 1 dia a menos. Bug achado e corrigido em 30/12/2026 (caso
          // JESULA GERMEIL: contrato nasceu com diaVencimento 16 em vez
          // de 17, igual a dataInicio).
          diaVencimento: dataInicio.getUTCDate(),
          indiceReajuste: inquilino.indiceReajuste || null,
          tipoGarantia: inquilino.tipoGarantia || null,
          valorCaucao: inquilino.valorCaucao || null,
          // Índice de Reajuste, Tipo de Garantia e Valor da Caução não
          // têm mais campo na etapa 3 do cadastro de inquilino -- não
          // trava a criação automática do contrato por causa deles,
          // mesmo que "Contratos" os exija.
          ignorarObrigatorios: ['indiceReajuste', 'tipoGarantia', 'valorCaucao'],
        });

        contratoId = contrato.id;

        // NÃO gera cobrança aqui -- regra já estabelecida em
        // contratoService.criar/clicksignService.processarWebhook: a
        // cobrança do aluguel só nasce depois que o contrato for
        // assinado de verdade na Clicksign (evento "close"/"auto_close").
        // Contrato recém-criado começa como "PENDENTE", não assinado.

      }

    } catch (erroContrato) {

      console.error(
        'Erro ao gerar contrato automático para novo inquilino:',
        erroContrato.message
      );

      avisoContrato =
        erroContrato.message ||
        'Inquilino cadastrado, mas não foi possível gerar o contrato automático.';

    }

  }

  return { ...inquilino, avisoContrato, contratoId };
};

const atualizar = async (id, dados, autor = null) => {

  // Default true pra não quebrar chamada antiga que não manda esse
  // campo -- só vira "não" quando o popup "Enviar vistoria de
  // entrega?" (ver InquilinoForm/página de edição) for respondido assim.
  const gerarVistoriaEntrega = dados.gerarVistoriaEntrega !== false;
  delete dados.gerarVistoriaEntrega;

  const anterior = await prisma.inquilino.findUnique({
    where: { id }
  });

  dados = sanitizar(dados);

  // Atualização parcial não pode reprovar por "faltar" um campo que já
  // está preenchido desde a criação -- valida o resultado final
  // (anterior + alterações), não só o pedaço enviado nesta chamada.
  await campoObrigatorioService.validar('inquilino', { ...anterior, ...dados });

  const mudandoKitnet = Boolean(
    anterior &&
    dados.kitnetId &&
    dados.kitnetId !== anterior.kitnetId
  );

  // Valida ANTES de efetivar a troca -- checar depois do update já é
  // tarde demais, o inquilino já teria sido movido pra kitnet ocupada.
  const ficandoAtivo = dados.ativo !== false && (anterior?.ativo !== false || dados.ativo === true);
  if (mudandoKitnet && ficandoAtivo) {
    await validarKitnetLivre(dados.kitnetId, { ignorarInquilinoId: id });
  }

  // Mesmo CPF duas vezes só interessa checar quando ele muda nesta
  // chamada, ou quando o inquilino está sendo reativado (ex.: "Inativo"
  // -> "Ativo" de novo) -- editar qualquer outro campo de um cadastro que
  // já tinha esse CPF antes não deve travar o salvar.
  const cpfMudou = dados.cpf !== undefined && dados.cpf !== anterior?.cpf;
  const reativando = dados.ativo === true && anterior?.ativo === false;
  if (ficandoAtivo && (cpfMudou || reativando)) {
    await validarCpfUnico(
      dados.cpf !== undefined ? dados.cpf : anterior?.cpf,
      dados.kitnetId || anterior?.kitnetId,
      { ignorarInquilinoId: id }
    );
  }

  const inquilino = await prisma.inquilino.update({
    where: { id },
    data: dados
  });

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "INQUILINOS",
    registroId: inquilino.id,
    acao: "ATUALIZAR",
    valorAnterior: anterior,
    valorNovo: inquilino
  });

  const alteracoes = diffCampos(anterior, inquilino, CAMPOS_INQUILINO);

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "INQUILINOS",
    acao: "ATUALIZAR",
    descricao: alteracoes
      ? `Inquilino "${inquilino.nome}" atualizado por ${autor?.nome || "Sistema"}: ${alteracoes}.`
      : `Inquilino "${inquilino.nome}" atualizado por ${autor?.nome || "Sistema"}.`
  });

  // Correção de CPF/nome/email/telefone depois que o cliente já existe
  // na Asaas precisa ser EMPURRADA pra lá na hora -- sem isso, o boleto
  // continua saindo com o dado antigo porque o cliente remoto nunca é
  // atualizado sozinho (foi exatamente isso que causou o boleto do
  // DIHAN sair com o CPF do RENATO em 11-12/2026: o CPF foi corrigido
  // aqui no banco, mas ninguém avisou a Asaas).
  if (
    inquilino.asaasCustomerId &&
    (cpfMudou || dados.nome !== undefined || dados.email !== undefined || dados.telefone !== undefined)
  ) {
    try {
      const asaasService = require('./asaasService');
      await asaasService.sincronizarClienteAsaas(inquilino);
    } catch (erroSync) {
      console.error(
        `[inquilinoService] Falha ao sincronizar inquilino ${inquilino.id} com a Asaas:`,
        erroSync.message
      );
    }
  }

  if (mudandoKitnet) {

    // Só esvazia a kitnet antiga se não sobrou outro inquilino/contrato
    // ativo nela (pode ser uma república, com mais de um morador).
    if (!(await kitnetAindaOcupada(anterior.kitnetId, { ignorarInquilinoId: id }))) {
      await prisma.kitnet.update({
        where: {
          id: anterior.kitnetId
        },
        data: {
          ocupada: false,
          status: 'DISPONIVEL'
        }
      });
      if (gerarVistoriaEntrega) {
        gerarVistoriaDeEntrega(anterior.kitnetId);
      }
    }

    await prisma.kitnet.update({
      where: {
        id: dados.kitnetId
      },
      data: {
        ocupada: true,
        status: 'OCUPADA'
      }
    });

  }

  return inquilino;
};

const remover = async (id, autor, opcoes = {}) => {

  const gerarVistoriaEntrega = opcoes.gerarVistoriaEntrega !== false;

  // "Correção de cadastro" (ver exigirConfirmacaoTerminoAntecipado,
  // permitirCorrecaoCadastro): exclusão pra desfazer um inquilino
  // cadastrado errado -- não é o inquilino saindo de verdade, então
  // NÃO esvazia a kitnet (nem gera vistoria, que já fica de fora
  // nesse caso -- ver middleware). Pedido do usuário em 17/12/2026.
  const encerrarOcupacao = opcoes.encerrarOcupacao !== false;

  const inquilino = await prisma.inquilino.findUnique({
    where: { id },
    include: { receitas: true }
  });

  if (!inquilino) {
    throw new Error('Inquilino não encontrado.');
  }

  // PROIBIDO: excluir o inquilino some com o vínculo da receita (ela
  // não é apagada, só fica sem inquilino nem contrato -- ver schema),
  // e aí nenhuma trava de cobrança duplicada enxerga mais ela. Foi
  // exatamente isso que gerou dois boletos reais pro mesmo aluguel em
  // 10/11/2026 (Luís Eduardo): o inquilino foi excluído com uma
  // cobrança já em aberto, ela ficou órfã, e uma segunda cobrança do
  // mesmo mês foi criada sem ninguém saber que já existia uma.
  // Mesma trava que contratoService.remover() já tem pra contrato --
  // aqui pro inquilino.
  if (inquilino.receitas.length > 0) {
    const erro = new Error(
      `PROIBIDO: esse inquilino tem ${inquilino.receitas.length} cobrança(s) vinculada(s) -- não é possível excluir. Resolva (cancele, pague ou reatribua) cada cobrança antes de excluir o inquilino.`
    );
    erro.status = 400;
    throw erro;
  }

  if (encerrarOcupacao && !(await kitnetAindaOcupada(inquilino.kitnetId, { ignorarInquilinoId: id }))) {
    await prisma.kitnet.update({
      where: {
        id: inquilino.kitnetId
      },
      data: {
        ocupada: false,
        status: 'DISPONIVEL'
      }
    });
    if (gerarVistoriaEntrega) {
      gerarVistoriaDeEntrega(inquilino.kitnetId);
    }
  }

  const removido = await prisma.inquilino.delete({
    where: { id }
  });

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "INQUILINOS",
    registroId: id,
    acao: "EXCLUIR",
    valorAnterior: inquilino,
    valorNovo: null
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "INQUILINOS",
    acao: "EXCLUIR",
    descricao: opcoes.motivoExclusao === 'CORRECAO_CADASTRO'
      ? `Inquilino "${inquilino.nome}" excluído por ${autor?.nome || "Sistema"} (correção de cadastro${opcoes.observacaoExclusao ? `: ${opcoes.observacaoExclusao}` : ""}) -- kitnet mantida como estava.`
      : `Inquilino "${inquilino.nome}" excluído por ${autor?.nome || "Sistema"}.`
  });

  return removido;
};

module.exports = {
  listar,
  buscarPorId,
  criar,
  atualizar,
  remover
};
