const prisma = require('../config/prisma');
const { paraDataOuNull } = require('../utils/data');

const ClicksignApiV3 = require("./ClicksignApiV3");
const signatarioFixoService = require("./signatarioFixoService");
const logService = require("./logService");
const auditoriaService = require("./auditoriaService");
const WhatsappService = require("./whatsappService");
const notificacaoService = require("./notificacaoService");
const contratoDocumentoService = require("./contratoDocumentoService");
const campoObrigatorioService = require("./campoObrigatorioService");
const receitaService = require("./receitaService");
const { filtroContrato } = require("../utils/escopoLocador");
const { kitnetAindaOcupada, inquilinoTemOutroContratoAtivo, gerarVistoriaDeEntrega } = require("../utils/kitnetOcupacao");
const { diffCampos } = require("../utils/diffCampos");
const { calcularFimCicloAtual } = require("../utils/cicloContrato");

// Mesmo problema do vistoriaService.semMidia -- arquivoDados é o
// PDF/foto do contrato em base64 (às vezes alguns MB), que não precisa
// ir pro log de auditoria. Bug real encontrado em 25/11/2026 (ver
// vistoriaService.semMidia pro contexto completo).
function semArquivo(contrato) {
  if (!contrato) return contrato;
  const { arquivoDados, ...resto } = contrato;
  return resto;
}

const CAMPOS_CONTRATO = {
  status: 'status',
  valorAluguel: { rotulo: 'valor do aluguel', tipo: 'moeda' },
  diaVencimento: 'dia de vencimento',
  dataInicio: { rotulo: 'data de início', tipo: 'data' },
  dataFim: { rotulo: 'data de fim', tipo: 'data' },
};

const {
  formatarDataExtensa,
  formatarMoeda,
  moedaPorExtenso,
  numeroPorExtenso,
  somarMeses,
  enderecoUnidade,
  enderecoLocador,
} = contratoDocumentoService;

// Nome de arquivo legível pro documento no Clicksign -- antes ficava
// "contrato-<uuid>.pdf", sem nenhuma relação visível com o inquilino.
const slugificarNomeArquivo = (nome) => {
  return (nome || 'inquilino')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-zA-Z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .toLowerCase();
};

const DIAS_ALERTA_VENCIMENTO = 10;

// Mais de um lembrete conforme o prazo aperta -- um aviso só lá na
// primeira marca (10 dias) é fácil de passar batido; 5 e 3 dias dão
// mais uma chance de o funcionário encerrar o contrato na mão, se for
// o caso -- a renovação em si acontece sozinha (verificarContratosJob),
// não precisa mais de ação nenhuma pra continuar. Checa da MAIOR pra
// MENOR: se o job ficou fora do ar um dia e pulou uma marca exata, a
// próxima rodada ainda manda os avisos que ficaram pra trás (cada um
// dedupado pelo próprio título).
const MARCOS_LEMBRETE_VENCIMENTO = [10, 5, 3];

// Notifica (uma única vez por contrato POR MARCO) quando o contrato
// está a até DIAS_ALERTA_VENCIMENTO dias do fim. Chamado tanto na hora de criar o
// contrato (pra já avisar se ele já nascer perto do vencimento) quanto
// pelo job diário que varre os contratos já em andamento.
const notificarSeVencimentoProximo = async (contrato) => {

  if (!contrato.dataFim || !['ATIVO', 'PENDENTE'].includes(contrato.status)) return;

  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);

  const fim = new Date(contrato.dataFim);
  fim.setHours(0, 0, 0, 0);

  const diasRestantes = Math.round((fim - hoje) / (1000 * 60 * 60 * 24));

  if (diasRestantes < 0 || diasRestantes > DIAS_ALERTA_VENCIMENTO) return;

  const link = `/contratos/${contrato.id}`;
  const prazoVencimento = diasRestantes === 0 ? 'hoje' : `em ${diasRestantes} dia(s)`;

  // Todo marco já atingido (diasRestantes <= marco) que ainda não foi
  // notificado manda o lembrete dele -- ordem decrescente só pra sair
  // em ordem cronológica quando mais de um marco é pego de uma vez
  // (ex.: job ficou fora do ar e pulou o de 5 dias, aí quando roda de
  // novo com 3 dias restantes manda os dois: o de 5 e o de 3).
  const marcosAtingidos = MARCOS_LEMBRETE_VENCIMENTO
    .filter((marco) => diasRestantes <= marco)
    .sort((a, b) => b - a);

  if (marcosAtingidos.length === 0) return;

  const inquilino = contrato.inquilino || await prisma.inquilino.findUnique({
    where: { id: contrato.inquilinoId }
  });

  for (const marco of marcosAtingidos) {

    // Marco 10 mantém o título original (notificação já em produção,
    // dedupada por ele) -- 5 e 3 são lembretes extras, cada um com o
    // próprio título pra não dedupar em cima do primeiro aviso.
    const titulo = marco === 10
      ? 'Contrato próximo do vencimento'
      : `Contrato quase vencendo -- lembrete de ${marco} dias`;

    const jaNotificado = await prisma.notificacao.findFirst({
      where: { link, titulo }
    });

    if (jaNotificado) continue;

    await notificacaoService.criar({
      origem: 'SISTEMA',
      titulo,
      mensagem: await notificacaoService.renderizarMensagem(
        'CONTRATO_VENCENDO',
        { inquilino: inquilino?.nome || 'um inquilino', prazo: prazoVencimento, data: fim.toLocaleDateString('pt-BR') },
        `O contrato de ${inquilino?.nome || 'um inquilino'} vence ${prazoVencimento} (${fim.toLocaleDateString('pt-BR')}) -- renova automaticamente sozinho; encerre manualmente se for o caso.`
      ),
      link
    });

  }

};

// A tela de edição pré-preenche o formulário espalhando o contrato
// inteiro (que vem com locador/unidade/kitnet/inquilino/receitas
// aninhados), e reenvia tudo isso no salvar -- sem isso o
// prisma.contrato.update() quebra com "Unknown argument" pros campos
// de relação.
const sanitizar = (dados) => {

  delete dados.id;
  delete dados.createdAt;
  delete dados.updatedAt;
  delete dados.locador;
  delete dados.unidade;
  delete dados.kitnet;
  delete dados.inquilino;
  delete dados.receitas;

  return dados;

};

const listar = (usuario) => {
  return prisma.contrato.findMany({
    where: filtroContrato(usuario),
    // arquivoDados é o PDF/foto do contrato em base64 -- pode ter vários MB
    // por contrato. Incluir isso na listagem inteira (em vez de só na tela
    // de um contrato, ou no download em /:id/arquivo) fazia essa rota
    // devolver 200+ MB de resposta e travar as telas de Contratos/Arquivo
    // de Contratos carregando por muito tempo.
    omit: { arquivoDados: true },
    include: {
      locador: true,
      unidade: true,
      kitnet: true,
      inquilino: true,
      receitas: true
    },
    orderBy: {
      createdAt: 'desc'
    }
  });
};

// Contratos enviados pra assinatura (API v3/envelopes) -- usado no
// dashboard de /clicksign, que antes só enxergava a API v1 (documentos
// avulsos, ver ClicksignApiV3.js) e por isso nunca mostrava contratos de
// verdade ainda aguardando assinatura, mesmo com um pendente de verdade
// na própria Clicksign (bug relatado pelo usuário em 10/12/2026).
const listarEnviadosClicksign = (usuario) => {
  return prisma.contrato.findMany({
    where: {
      ...filtroContrato(usuario),
      clicksignEnvelopeId: { not: null },
    },
    select: {
      id: true,
      status: true,
      clicksignEnvelopeId: true,
      clicksignSigningUrl: true,
      clicksignEnviadoEm: true,
      inquilino: { select: { nome: true, email: true } },
    },
    orderBy: { clicksignEnviadoEm: 'desc' },
  });
};

const buscarPorId = async (id, usuario) => {

  const contrato = await prisma.contrato.findUnique({
    where: { id },
    include: {
      locador: true,
      unidade: true,
      kitnet: true,
      inquilino: true,
      receitas: true
    }
  });

  if (usuario?.locadorId && contrato && contrato.locadorId !== usuario.locadorId) {
    return null;
  }

  return contrato;

};

const criar = async (dados, usuario) => {

  if (usuario?.locadorId && dados.locadorId && dados.locadorId !== usuario.locadorId) {
    throw new Error('Você só pode criar contratos para o seu próprio locador.');
  }

  // Signatários extras não são mais definidos na criação do contrato --
  // agora são escolhidos na hora de enviar à Clicksign (ver
  // enviarParaClicksign). Não é campo do model Contrato, então sai do
  // payload antes do create, se vier.
  delete dados.signatariosExtras;

  // O cadastro de Inquilino já exige na etapa 3 os mesmos campos que
  // "Contratos" marca como obrigatórios, então o contrato automático
  // normalmente chega aqui completo. `ignorarObrigatorios` cobre o caso
  // de um campo (ex.: Índice de Reajuste) não ter mais entrada nenhuma
  // naquele formulário -- não faz sentido travar por ele; dá pra
  // completar depois editando o contrato.
  const pularValidacaoObrigatorios = dados.pularValidacaoObrigatorios === true;
  const ignorarObrigatorios = dados.ignorarObrigatorios || [];
  delete dados.pularValidacaoObrigatorios;
  delete dados.ignorarObrigatorios;

  if (!pularValidacaoObrigatorios) {
    await campoObrigatorioService.validar('contrato', dados, { ignorar: ignorarObrigatorios });
  }

  if (!dados.dataInicio) {
    throw new Error('Data de início do contrato é obrigatória.');
  }
  dados.dataInicio = new Date(dados.dataInicio);
  dados.dataFim = dados.dataFim !== undefined ? paraDataOuNull(dados.dataFim) : null;

  // Sem data final informada, o contrato vale por 4 meses a partir do
  // início -- valor padrão, ainda editável em Contratos depois.
  if (!dados.dataFim) {
    const fimPadrao = new Date(dados.dataInicio);
    fimPadrao.setMonth(fimPadrao.getMonth() + 4);
    dados.dataFim = fimPadrao;
  }

  const kitnet = await prisma.kitnet.findUnique({
    where: {
      id: dados.kitnetId
    }
  });

  const unidade = await prisma.unidade.findUnique({
    where: {
      id: dados.unidadeId
    }
  });

  const locador = await prisma.locador.findUnique({
    where: {
      id: dados.locadorId
    }
  });

  const inquilino = await prisma.inquilino.findUnique({
    where: {
      id: dados.inquilinoId
    }
  });

  if (!kitnet) {
    throw new Error('Kitnet não encontrada.');
  }

  if (!unidade) {
    throw new Error('Unidade não encontrada.');
  }

  if (!locador) {
    throw new Error('Locador não encontrado.');
  }

  if (!inquilino) {
    throw new Error('Inquilino não encontrado.');
  }

  // "PENDENTE" entra na checagem junto de "ATIVO": um contrato recém-criado
  // fica pendente até a assinatura na Clicksign, mas já ocupa a kitnet/o
  // inquilino nesse meio-tempo — sem isso dava pra criar dois contratos
  // pro mesmo inquilino/kitnet enquanto o primeiro ainda esperava assinatura.
  const statusEmVigor = { in: ["ATIVO", "PENDENTE"] };

  const contratoAtivo = await prisma.contrato.findFirst({
    where: {
      inquilinoId: dados.inquilinoId,
      status: statusEmVigor
    }
  });

  const contratoKitnet = await prisma.contrato.findFirst({
    where: {
      kitnetId: dados.kitnetId,
      status: statusEmVigor
    }
  });

  if (contratoKitnet) {
    throw new Error(
      "Esta kitnet já possui um contrato ativo."
    );
  }

  const contratoUnidade = await prisma.contrato.findFirst({
    where: {
      unidadeId: dados.unidadeId,
      kitnetId: dados.kitnetId,
      status: statusEmVigor
    }
  });

  if (
    contratoUnidade &&
    contratoUnidade.id !== contratoKitnet?.id
  ) {
    throw new Error(
      "Já existe um contrato ativo para esta unidade/kitnet."
    );
  }

  if (contratoAtivo) {
    throw new Error(
      "Este inquilino já possui um contrato ativo."
    );
  }

  if (kitnet.unidadeId !== unidade.id) {
    throw new Error(
      'A kitnet informada não pertence à unidade selecionada.'
    );
  }

  if (unidade.locadorId !== locador.id) {
    throw new Error(
      'A unidade informada não pertence ao locador selecionado.'
    );
  }

  if (inquilino.kitnetId !== kitnet.id) {
    throw new Error(
      'O inquilino informado não pertence à kitnet selecionada.'
    );
  }

  // Não checamos kitnet.ocupada aqui: esse flag é marcado assim que um
  // inquilino é vinculado (inquilinoService.criar), antes de chegar
  // neste ponto — checar aqui sempre barraria a criação. A checagem
  // real de contrato duplicado já é feita acima via `contratoKitnet`.

  if (dados.valorAluguel <= 0) {
    throw new Error(
      'Valor do aluguel inválido.'
    );
  }

  if (
    dados.diaVencimento < 1 ||
    dados.diaVencimento > 31
  ) {
    throw new Error(
      'Dia de vencimento inválido.'
    );
  }

  if (
    dados.dataFim &&
    new Date(dados.dataFim) <= new Date(dados.dataInicio)
  ) {
    throw new Error(
      'A data final deve ser maior que a data inicial.'
    );
  }

  const contrato = await prisma.contrato.create({
    data: dados
  });

  await auditoriaService.registrar({
    usuarioId: null,
    usuarioNome: "Sistema",
    modulo: "CONTRATOS",
    registroId: contrato.id,
    acao: "CRIAR",
    valorAnterior: null,
    valorNovo: semArquivo(contrato)
  });

  // O contrato NÃO é mais enviado à Clicksign automaticamente aqui --
  // fica só salvo no VIME. O envio agora é uma ação separada e
  // deliberada (ver enviarParaClicksign), pedida depois que o usuário
  // confere o demonstrativo do contrato na tela.
  //
  // Arquivo de Contratos (origem MANUAL) é contrato antigo, de outro
  // sistema -- o inquilino já sabe que tem contrato, não é novidade
  // nenhuma pra ele. Esse aviso é só pro fluxo normal (contrato novo,
  // gerado aqui dentro).
  if (contrato.origem !== 'MANUAL') {

    try {

      await WhatsappService.enviarMensagem({
        numero: inquilino.telefone,
        mensagem: `Olá ${inquilino.nome}, seu contrato foi criado com sucesso. Em breve você receberá o link para assinatura.`
      });

    } catch (integracaoError) {

      console.error(
        "Erro ao enviar mensagem de WhatsApp na criação do contrato:",
        integracaoError.message
      );

    }

  }

  // A receita/cobrança do aluguel é criada só depois que o contrato
  // for assinado de verdade (ver processarWebhook -> "signature_finished").

  await prisma.kitnet.update({
    where: {
      id: dados.kitnetId
    },
    data: {
      ocupada: true,
      status: 'OCUPADA'
    }
  });

  await prisma.inquilino.update({
    where: {
      id: dados.inquilinoId
    },
    data: {
      ativo: true
    }
  });

  await logService.registrar({
    usuarioId: usuario?.id || null,
    usuarioNome: usuario?.nome || "Sistema",
    modulo: "CONTRATOS",
    acao: "CRIAR",
    descricao: `Contrato de "${inquilino.nome}" na kitnet ${kitnet.numero} criado por ${usuario?.nome || "Sistema"}.`
  });

  await notificacaoService.criar({
    origem: "SISTEMA",
    titulo: "Novo contrato criado",
    mensagem: await notificacaoService.renderizarMensagem(
      'CONTRATO_NOVO',
      { inquilino: inquilino.nome, kitnet: kitnet.numero },
      `Contrato de ${inquilino.nome} na kitnet ${kitnet.numero} foi criado.`
    ),
    link: `/contratos/${contrato.id}`
  });

  try {
    await notificarSeVencimentoProximo({ ...contrato, inquilino });
  } catch (erroNotificacao) {
    console.error("Erro ao notificar vencimento próximo do contrato recém-criado:", erroNotificacao.message);
  }

  return contrato;

};

const atualizar = async (id, dados, autor) => {

  // Log em cada etapa -- bug relatado em 30/11/2026: edição de contrato
  // falhando sem deixar rastro nenhum (nem erro, nem auditoria). Com
  // isso, qualquer falha futura (nesta função ou em outra chamada por
  // baixo dela) sempre vai deixar pelo menos esses pontos no log do
  // servidor pra saber até onde chegou.
  console.log(`[contratoService.atualizar] início -- contrato=${id} campos=${Object.keys(dados || {}).join(",")}`);

  // Já cumpriu seu papel no middleware (exigirConfirmacaoEdicaoVencimentoContrato)
  // -- não é coluna do Contrato, o Prisma quebra com "Unknown argument"
  // se sobrar aqui.
  delete dados.senhaConfirmacao;

  dados = sanitizar(dados);

  // Mesma saída que criar() já tem pro Arquivo de Contratos (origem
  // MANUAL) -- sem isso, editar um contrato do Arquivo reprovava pelos
  // campos que o admin marcou obrigatório em Campos Obrigatórios pro
  // contrato normal (Garantia/Caução/Reajuste), mesmo esses campos nem
  // aparecendo na tela do Arquivo. ignorarObrigatorios não é coluna do
  // model -- sai do payload antes do update, senão o Prisma quebra com
  // "Unknown argument".
  const ignorarObrigatorios = dados.ignorarObrigatorios || [];
  delete dados.ignorarObrigatorios;

  const anterior = await prisma.contrato.findUnique({
    where: { id }
  });

  // Trava pedida pelo usuário em 21/12/2026: usuários vinham errando o
  // processo mexendo em início/fim do contrato na tela de Editar. Só o
  // ADMINISTRADOR pode mudar a Data de Início DE VERDADE; a Data de Fim
  // NUNCA é aceita vinda do formulário -- é sempre recalculada como
  // início + 4 meses (mesmo padrão do valor padrão em `criar()` acima),
  // e só muda de verdade quando o início muda. Compara com o valor que
  // já estava salvo (igual exigirConfirmacaoEdicaoVencimentoContrato faz
  // pro dia de vencimento) -- o formulário de Editar manda o início
  // atual de volta mesmo sem mudar nada, então só barra quem não é
  // ADMINISTRADOR se o valor realmente for diferente. Não afeta
  // `encerrar()`/`renovar()`/`reativar()`, que mexem em dataFim direto
  // no banco (ações deliberadas, com a própria trava de senha), nem a
  // criação do contrato (`criar()`), que continua aceitando a data
  // informada ali.
  if (dados.dataInicio !== undefined) {

    if (!dados.dataInicio) {
      throw new Error('Data de início do contrato é obrigatória.');
    }

    const dataInicioNova = new Date(dados.dataInicio);
    // Compara só o dia (não o timestamp exato) -- alguns contratos
    // antigos têm dataInicio salva com um resquício de hora (ex.:
    // 03:00 em vez de 00:00), e comparar o timestamp cru faria o
    // formulário de Editar "ver" uma mudança que não existe de
    // verdade, barrando quem não é ADMINISTRADOR por nada.
    const realmenteMudou = !anterior?.dataInicio ||
      new Date(anterior.dataInicio).toISOString().slice(0, 10) !== dataInicioNova.toISOString().slice(0, 10);

    if (realmenteMudou && autor?.perfil !== 'ADMINISTRADOR') {
      throw new Error('Só o administrador pode alterar a data de início do contrato.');
    }

    dados.dataInicio = dataInicioNova;

    if (realmenteMudou) {
      const novoFim = new Date(dataInicioNova);
      novoFim.setMonth(novoFim.getMonth() + 4);
      dados.dataFim = novoFim;
    } else {
      delete dados.dataFim;
    }

  } else {

    delete dados.dataFim;

  }

  // Editar esse campo direto aqui (tela normal de edição) pulava TODA a
  // cascata que só `encerrar()` faz (liberar a kitnet, desativar o
  // inquilino, cancelar receita recorrente/futura, gerar vistoria de
  // entrega, notificar, cancelar envelope da Clicksign) -- a kitnet
  // ficava "Ocupada" fantasma pra sempre. Bug relatado em 23/11/2026:
  // kitnet 22 da VIME I. Força sempre passar pelo botão dedicado
  // "Encerrar contrato" (que já exige senha + motivo).
  if (dados.status === 'ENCERRADO' && anterior?.status !== 'ENCERRADO') {
    throw new Error('Pra encerrar um contrato, use o botão "Encerrar contrato" (exige senha e motivo) -- não dá pra encerrar editando esse campo aqui.');
  }

  // Atualização parcial não pode reprovar por "faltar" um campo que já
  // está preenchido desde a criação -- valida o resultado final
  // (anterior + alterações), não só o pedaço enviado nesta chamada.
  await campoObrigatorioService.validar('contrato', { ...anterior, ...dados }, { ignorar: ignorarObrigatorios });

  if (dados.inquilinoId && dados.inquilinoId !== anterior?.inquilinoId) {

    const contratoAtivo = await prisma.contrato.findFirst({
      where: {
        inquilinoId: dados.inquilinoId,
        status: { in: ["ATIVO", "PENDENTE"] },
        id: { not: id },
      }
    });

    if (contratoAtivo) {
      throw new Error("Este inquilino já possui um contrato ativo.");
    }

  }

  console.log(`[contratoService.atualizar] validação OK, chamando prisma.contrato.update -- contrato=${id}`);

  const contrato = await prisma.contrato.update({
    where: { id },
    data: dados
  });

  console.log(`[contratoService.atualizar] update no banco OK -- contrato=${id}`);

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "CONTRATOS",
    registroId: contrato.id,
    acao: "ATUALIZAR",
    valorAnterior: semArquivo(anterior),
    valorNovo: semArquivo(contrato)
  });

  const alteracoes = diffCampos(anterior, contrato, CAMPOS_CONTRATO);

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "CONTRATOS",
    acao: "ATUALIZAR",
    descricao: `Contrato ${contrato.id} atualizado por ${autor?.nome || "Sistema"}${alteracoes ? `: ${alteracoes}` : ""}.`
  });

  return contrato;

};

const remover = async (id, autor, opcoes = {}) => {

  const gerarVistoriaEntrega = opcoes.gerarVistoriaEntrega !== false;

  // "Correção de cadastro" (ver exigirConfirmacaoTerminoAntecipado,
  // permitirCorrecaoCadastro): exclusão pra desfazer um contrato
  // cadastrado errado (kitnet/data trocada, duplicado...) -- não é um
  // inquilino saindo de verdade, então NÃO esvazia a kitnet nem
  // desativa o inquilino (nem gera vistoria, que também fica de fora
  // nesse caso -- ver controller). Pedido do usuário em 17/12/2026.
  const encerrarOcupacao = opcoes.encerrarOcupacao !== false;

  const contrato = await prisma.contrato.findUnique({
    where: { id },
    include: {
      receitas: true
    }
  });

  if (!contrato) {
    throw new Error('Contrato não encontrado.');
  }

  if (contrato.receitas.length > 0) {
    throw new Error(
      'Não é possível excluir um contrato que possui receitas vinculadas.'
    );
  }

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "CONTRATOS",
    registroId: contrato.id,
    acao: "EXCLUIR",
    valorAnterior: semArquivo(contrato),
    valorNovo: null
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "CONTRATOS",
    acao: "EXCLUIR",
    descricao: opcoes.motivoExclusao === 'CORRECAO_CADASTRO'
      ? `Contrato ${contrato.id} excluído por ${autor?.nome || "Sistema"} (correção de cadastro${opcoes.observacaoExclusao ? `: ${opcoes.observacaoExclusao}` : ""}) -- kitnet e inquilino mantidos como estavam.`
      : `Contrato ${contrato.id} excluído por ${autor?.nome || "Sistema"}.`
  });

  // Só esvazia a kitnet/desativa o inquilino se não sobrou outro
  // inquilino/contrato ativo ligado a eles (ex.: kitnet compartilhada,
  // ou um contrato novo já criado antes de excluir o antigo).
  // ignorarInquilinoId é necessário aqui: nesse ponto o inquilino desse
  // próprio contrato ainda está com ativo:true (só é desativado abaixo),
  // então sem isso ele sempre contava como "sobrou morador".
  if (encerrarOcupacao && !(await kitnetAindaOcupada(contrato.kitnetId, { ignorarContratoId: id, ignorarInquilinoId: contrato.inquilinoId }))) {
    await prisma.kitnet.update({
      where: {
        id: contrato.kitnetId
      },
      data: {
        ocupada: false,
        status: "DISPONIVEL"
      }
    });
    if (gerarVistoriaEntrega) {
      gerarVistoriaDeEntrega(contrato.kitnetId);
    }
  }

  if (encerrarOcupacao && !(await inquilinoTemOutroContratoAtivo(contrato.inquilinoId, { ignorarContratoId: id }))) {
    await prisma.inquilino.update({
      where: {
        id: contrato.inquilinoId
      },
      data: {
        ativo: false
      }
    });
  }

  const removido = await prisma.contrato.delete({
    where: { id }
  });

  // Sem isso, uma notificação antiga continua linkando pra um id que
  // não existe mais -- clicar nela cai em "não encontrado" em vez de
  // abrir alguma coisa. Nunca pode impedir a exclusão em si.
  try {
    await notificacaoService.removerPorLink(`/contratos/${id}`);
  } catch (erro) {
    console.error('[notificacao] Falha ao limpar notificações do contrato excluído:', erro.message);
  }

  // Se esse contrato tinha ido pra assinatura, cancela o envelope lá
  // também -- senão o inquilino (ou qualquer signatário) continua
  // conseguindo abrir o link e assinar um contrato que não existe mais
  // aqui. Não há "excluir" de verdade na API da Clicksign, cancelar é
  // o equivalente. Nunca pode impedir a exclusão em si, que já
  // aconteceu de qualquer forma.
  if (contrato.clicksignEnvelopeId) {
    try {
      await ClicksignApiV3.cancelarEnvelope(contrato.clicksignEnvelopeId);
    } catch (erro) {
      console.error('[clicksign] Falha ao cancelar envelope do contrato excluído:', erro.message);
    }
  }

  return removido;

};

// Arquivo do "Adicionar Contrato" (ver controller) -- dados = null apaga
// o anexo (usado por removerArquivo).
const anexarArquivo = (id, { arquivoDados, arquivoTipo, arquivoNomeOriginal }) => {
  return prisma.contrato.update({
    where: { id },
    data: { arquivoDados, arquivoTipo, arquivoNomeOriginal },
  });
};

const encerrar = async (id, autor, opcoes = {}) => {

  const gerarVistoriaEntrega = opcoes.gerarVistoriaEntrega !== false;

  // Presente = quebra de contrato (excluir inquilino/contrato/kitnet
  // ou encerrar manualmente, ANTES do dataFim de verdade -- ver
  // permissaoMiddleware.exigirConfirmacaoTerminoAntecipado, que já
  // validou motivo+observação+senha antes de chegar aqui). Ausente =
  // encerramento normal, no fim natural do contrato.
  const { motivoEncerramento, observacaoEncerramento } = opcoes;

  // "FIM_DE_CONTRATO" é o motivo calmo de exigirConfirmacaoTerminoAntecipado
  // (permitirFimNormal) -- encerra ANTES do dataFim, mas não é
  // abandono/inadimplência/quebra do inquilino. Pedido do usuário em
  // 27/11/2026: precisa dar pra encerrar manualmente "sem motivo
  // alarmante". Conta como término antecipado pra fins de dataFim
  // (muda pra hoje), mas não entra na narrativa de quebra (notificação,
  // classificação de receita, destaque vermelho na tela do contrato).
  const ehQuebraDeContrato = !!motivoEncerramento && motivoEncerramento !== "FIM_DE_CONTRATO";

  // Sem o include, contrato.inquilino ficava undefined e a mensagem de
  // encerramento (mais abaixo) tentava mandar pro telefone vazio --
  // nunca chegava a ninguém, só criava um contato "55" fantasma no
  // WhatsApp a cada contrato encerrado.
  const contrato = await prisma.contrato.findUnique({
    where: { id },
    include: { inquilino: true, kitnet: { include: { unidade: true } } }
  });

  if (!contrato) {
    throw new Error('Contrato não encontrado.');
  }

  const contratoEncerrado = await prisma.contrato.update({
    where: { id },
    data: {
      status: 'ENCERRADO',
      // Quebra de contrato: a data real do fim é AGORA, não a que
      // estava planejada (nunca deixa um contrato "encerrado" com
      // dataFim ainda no futuro, que seria contraditório). Fim normal:
      // mantém o dataFim que já tinha (comportamento de sempre).
      dataFim: motivoEncerramento ? new Date() : (contrato.dataFim || new Date()),
      ...(motivoEncerramento && { motivoEncerramento, observacaoEncerramento }),
    }
  });

  if (!(await kitnetAindaOcupada(contrato.kitnetId, { ignorarContratoId: id, ignorarInquilinoId: contrato.inquilinoId }))) {
    await prisma.kitnet.update({
      where: {
        id: contrato.kitnetId
      },
      data: {
        ocupada: false,
        status: 'DISPONIVEL'
      }
    });
    if (gerarVistoriaEntrega) {
      gerarVistoriaDeEntrega(contrato.kitnetId);
    }
  }

  if (!(await inquilinoTemOutroContratoAtivo(contrato.inquilinoId, { ignorarContratoId: id }))) {
    await prisma.inquilino.update({
      where: {
        id: contrato.inquilinoId
      },
      data: {
        ativo: false
      }
    });
  }

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "CONTRATOS",
    registroId: contrato.id,
    acao: "ENCERRAR",
    valorAnterior: semArquivo(contrato),
    valorNovo: semArquivo(contratoEncerrado)
  });

  // Nenhuma receita do contrato é tocada ao encerrar -- nem cancelada,
  // nem excluída, nem reclassificada como inadimplência. Pedido do
  // usuário em 21/12/2026, depois de duas cobranças reais sumirem da
  // lista normal de Financeiro (iam pra /financeiro/inadimplentes
  // sozinhas) quando o contrato delas foi encerrado: uma cobrança já
  // gerada só pode ser excluída manualmente -- continua exatamente como
  // estava (Pendente, Atrasada, o que for), só ganha a etiqueta cinza
  // "Contrato encerrado" na tela (via receita.contrato.status, ver
  // FinanceiroReceitas.jsx), sem sair da lista nem mudar de status.
  // ANTES disso (pedido do usuário em 23/11/2026, revertido agora):
  // toda receita Pendente/Atrasada com vencimento até o fim do contrato
  // virava classificacaoInadimplencia="CONTRATO_ENCERRADO" e saía da
  // lista normal -- removido de propósito.

  // Mesma trava do job automático (verificarContratosJob) -- sem isso,
  // uma receita já PAGA e marcada recorrente continuava gerando o mês
  // seguinte sozinha mesmo com o contrato encerrado na mão.
  await prisma.receita.updateMany({
    where: {
      recorrente: true,
      OR: [
        { contratoId: contrato.id },
        { inquilinoId: contrato.inquilinoId, contratoId: null },
      ],
    },
    data: { recorrente: false },
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "CONTRATOS",
    acao: "ENCERRAR",
    descricao: `Contrato ${contrato.id} encerrado por ${autor?.nome || "Sistema"}.`
  });

  const MOTIVO_ROTULO = {
    ABANDONO: "Abandono",
    INADIMPLENCIA: "Inadimplência",
    QUEBRA_DO_INQUILINO: "Quebra do inquilino",
  };

  await notificacaoService.criar({
    origem: "SISTEMA",
    titulo: ehQuebraDeContrato ? "QUEBRA DE CONTRATO" : "Contrato encerrado",
    mensagem: ehQuebraDeContrato
      ? `${autor?.nome || "Alguém"} registrou quebra de contrato -- ${contrato.inquilino?.nome || "inquilino"} (${contrato.kitnet?.unidade?.nome || "?"}, kitnet ${contrato.kitnet?.nome || contrato.kitnet?.numero || "?"}), motivo: ${MOTIVO_ROTULO[motivoEncerramento] || motivoEncerramento}. Observação: ${observacaoEncerramento || "-"}`
      : await notificacaoService.renderizarMensagem(
          'CONTRATO_ENCERRADO',
          { contrato: contrato.id },
          `Contrato ${contrato.id} foi encerrado.`
        ),
    link: `/contratos/${contrato.id}`
  });

  try {
    await WhatsappService.enviarMensagem({
      numero: contrato.inquilino?.telefone,
      mensagem: "Seu contrato foi encerrado."
    });
  } catch (whatsappError) {
    console.error("Erro ao enviar WhatsApp de encerramento:", whatsappError.message);
  }

  // Mesma lógica de remover() -- contrato encerrado não pode continuar
  // "assinável" na Clicksign. Nunca pode travar o encerramento em si.
  if (contrato.clicksignEnvelopeId) {
    try {
      await ClicksignApiV3.cancelarEnvelope(contrato.clicksignEnvelopeId);
    } catch (erro) {
      console.error('[clicksign] Falha ao cancelar envelope do contrato encerrado:', erro.message);
    }
  }

  return contratoEncerrado;

};

// Desfaz um encerramento (manual ou automático, ex.: corte por
// inadimplência) -- pedido do usuário em 21/12/2026, depois de precisar
// reverter dois contratos na mão (banco direto) porque o botão "Ativar
// Contrato" não existia mais (editar o campo Status direto foi tirado em
// 23/11/2026 por pular essa mesma cascata). Restaura status/dataFim de
// ANTES do encerramento (lidos da própria Auditoria desse encerrar(),
// que já guarda o valorAnterior) -- cobre tanto quem encerrou antes da
// hora (dataFim empurrada pra "agora") quanto o fim natural do prazo.
// Sem auditoria pra achar (não deveria acontecer), cai num fallback
// razoável: ATIVO, dataFim = dataInicio + 4 meses.
const reativar = async (id, autor) => {

  const contrato = await prisma.contrato.findUnique({
    where: { id },
    include: { inquilino: true, kitnet: { include: { unidade: true } } },
  });

  if (!contrato) {
    throw new Error('Contrato não encontrado.');
  }

  if (contrato.status !== 'ENCERRADO') {
    throw new Error('Só dá pra reativar um contrato que esteja Encerrado.');
  }

  // Sem isso, reativar um contrato cuja kitnet já foi ocupada por outro
  // inquilino desde então deixaria dois contratos "ativos" disputando a
  // mesma kitnet ao mesmo tempo.
  const outroContratoNaKitnet = await prisma.contrato.findFirst({
    where: {
      kitnetId: contrato.kitnetId,
      status: { in: ['ATIVO', 'PENDENTE'] },
      id: { not: contrato.id },
    },
    include: { inquilino: { select: { nome: true } } },
  });

  if (outroContratoNaKitnet) {
    throw new Error(`Não dá pra reativar: a kitnet já está ocupada por outro contrato (${outroContratoNaKitnet.inquilino?.nome || 'outro inquilino'}). Resolva isso antes.`);
  }

  const ultimoEncerramento = await prisma.auditoria.findFirst({
    where: { modulo: 'CONTRATOS', acao: 'ENCERRAR', registroId: id },
    orderBy: { createdAt: 'desc' },
  });

  const statusRestaurado = ultimoEncerramento?.valorAnterior?.status || 'ATIVO';

  const dataFimRestaurada = ultimoEncerramento?.valorAnterior?.dataFim
    ? new Date(ultimoEncerramento.valorAnterior.dataFim)
    : (() => {
        const fim = new Date(contrato.dataInicio);
        fim.setMonth(fim.getMonth() + 4);
        return fim;
      })();

  const contratoReativado = await prisma.contrato.update({
    where: { id },
    data: {
      status: statusRestaurado,
      dataFim: dataFimRestaurada,
      motivoEncerramento: null,
      observacaoEncerramento: null,
    },
  });

  await prisma.kitnet.update({
    where: { id: contrato.kitnetId },
    data: { ocupada: true, status: 'OCUPADA' },
  });

  if (contrato.inquilinoId) {
    await prisma.inquilino.update({
      where: { id: contrato.inquilinoId },
      data: { ativo: true },
    });
  }

  // Cosmético -- o job de emissão (gerarCobrancasRecorrentesJob) olha
  // pro contrato.status, não pra esse flag, mas deixa a última receita
  // consistente com um contrato ativo de novo.
  const ultimaReceita = await prisma.receita.findFirst({
    where: { contratoId: id, status: { not: 'CANCELADA' } },
    orderBy: { vencimento: 'desc' },
  });

  if (ultimaReceita) {
    await prisma.receita.update({
      where: { id: ultimaReceita.id },
      data: { recorrente: true },
    });
  }

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "CONTRATOS",
    registroId: contrato.id,
    acao: "REATIVAR",
    valorAnterior: semArquivo(contrato),
    valorNovo: semArquivo(contratoReativado),
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "CONTRATOS",
    acao: "REATIVAR",
    descricao: `Contrato ${contrato.id} (${contrato.inquilino?.nome || "inquilino"}) reativado por ${autor?.nome || "Sistema"}.`
  });

  try {
    await notificacaoService.criar({
      origem: "SISTEMA",
      titulo: "Contrato reativado",
      mensagem: `${autor?.nome || "Alguém"} reativou o contrato de ${contrato.inquilino?.nome || "um inquilino"} (${contrato.kitnet?.unidade?.nome || "?"}, kitnet ${contrato.kitnet?.nome || contrato.kitnet?.numero || "?"}).`,
      link: `/contratos/${contrato.id}`
    });
  } catch (erroNotificacao) {
    console.error("Erro ao notificar reativação do contrato:", erroNotificacao.message);
  }

  return contratoReativado;

};

// Regra dos "4 ciclos" (pedido do usuário em 01/12/2026, revisitando o
// combinado de 26/11/2026): contrato vive em ciclos fixos de 4 em 4
// meses contados a partir do dataInicio ORIGINAL -- a renovação (manual
// ou automática) sempre pousa no fim do ciclo atual, no mesmo
// dia-do-mês do início de verdade, nunca "today + 4 meses" (isso fazia
// o dia-do-mês derivar conforme a data em que o job/clique acontecesse).
// Sem dataInicio pra ancorar (não deveria existir, mas por segurança),
// cai pro comportamento antigo.
const MESES_RENOVACAO = 4;

const renovar = async (id, autor) => {

  const anterior = await prisma.contrato.findUnique({
    where: { id }
  });

  if (!anterior) {
    throw new Error('Contrato não encontrado.');
  }

  const ciclo = anterior.dataInicio ? calcularFimCicloAtual(anterior.dataInicio) : null;
  const novaDataFim = ciclo ? ciclo.fimCiclo : somarMeses(new Date(), MESES_RENOVACAO);

  const contrato = await prisma.contrato.update({
    where: { id },
    data: {
      dataFim: novaDataFim,
      status: 'ATIVO',
    }
  });

  // Bug encontrado em 21/12/2026 (kitnet 16 da VIME VII, José Cerqueira):
  // antes de 26/11/2026 o job diário encerrava sozinho qualquer contrato
  // ATIVO com dataFim vencida (liberando a kitnet e desativando o
  // inquilino de verdade, via encerrar()); renovar() nasceu só pra
  // empurrar dataFim pra frente em contratos que NUNCA saíram de
  // verdade, então não tocava em kitnet/inquilino. Quando alguém usa
  // renovar() pra trazer de volta um contrato que folheou por aquele
  // encerramento automático (via clique manual, como aconteceu nesse
  // caso, ou futuramente), a kitnet e o inquilino ficavam presos como
  // vazios/inativos pra sempre, mesmo o contrato voltando a ATIVO.
  // Reocupar aqui é sempre seguro e idempotente -- quem já estava
  // ocupado/ativo simplesmente não muda.
  await prisma.kitnet.update({
    where: { id: contrato.kitnetId },
    data: { ocupada: true, status: 'OCUPADA' },
  });

  if (contrato.inquilinoId) {
    await prisma.inquilino.update({
      where: { id: contrato.inquilinoId },
      data: { ativo: true },
    });
  }

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "CONTRATOS",
    registroId: contrato.id,
    acao: "RENOVAR",
    valorAnterior: semArquivo(anterior),
    valorNovo: semArquivo(contrato)
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "CONTRATOS",
    acao: "RENOVAR",
    descricao: `Contrato ${contrato.id} renovado até ${new Date(novaDataFim).toLocaleDateString("pt-BR", { timeZone: "UTC" })} por ${autor?.nome || "Sistema"}.`
  });

  return contrato;

};

// Monta os dados no formato exato esperado pelo Modelo cadastrado na
// Clicksign (ver docs/modelo-contrato-clicksign.txt -- os nomes de
// campo aqui têm que bater 100% com os {{placeholders}} do modelo).
const montarDadosModeloClicksign = (contrato) => {

  const locador = contrato.locador || {};
  const inquilino = contrato.inquilino || {};
  const unidade = contrato.unidade || {};
  const kitnet = contrato.kitnet || {};

  const locadorEhPJ = (locador.tipoPessoa || 'PJ') === 'PJ';
  const locadorDocumento = locador.cpfCnpj || '';

  const dataInicio = contrato.dataInicio;
  const prazoMeses = inquilino.prazoContrato || null;
  const dataFim = contrato.dataFim || (prazoMeses ? somarMeses(dataInicio, prazoMeses) : null);

  const valorAluguel = contrato.valorAluguel || 0;
  const valorNotaPromissoria = valorAluguel * 3;
  const vencimentoNotaPromissoria = somarMeses(dataInicio, 1);

  return {
    locador_nome: locador.nome || '',
    locador_cpf: locadorEhPJ ? '' : locadorDocumento,
    locador_cnpj: locadorEhPJ ? locadorDocumento : '',
    locador_endereco: enderecoLocador(locador),
    inquilino_nome: inquilino.nome || '',
    inquilino_cpf: inquilino.cpf || '',
    kitnet_nome: kitnet.nome || kitnet.numero || '',
    nome_unidade: unidade.nome || '',
    unidade_logradouro: enderecoUnidade(unidade),
    cep_unidade: unidade.cep || '',
    inquilino_prazo: prazoMeses ? `${prazoMeses} (${numeroPorExtenso(prazoMeses)}) meses` : 'Indeterminado',
    inquilino_inicio_do_contrato: formatarDataExtensa(dataInicio),
    inquilino_fim_do_contrato: formatarDataExtensa(dataFim),
    unidade_dia_do_vencimento: String(contrato.diaVencimento || ''),
    unidade_valor_do_aluguel: formatarMoeda(valorAluguel),
    nota_promissoria_valor: formatarMoeda(valorNotaPromissoria),
    nota_promissoria_valor_extenso: moedaPorExtenso(valorNotaPromissoria),
    nota_promissoria_vencimento: formatarDataExtensa(vencimentoNotaPromissoria),
  };

};

// Envia o contrato pra Clicksign (API v3, Envelopes + Modelo) -- ação
// separada e deliberada, chamada só quando o usuário confere o
// demonstrativo e clica em "Enviar à Clicksign". `signatariosExtras`
// são signatários só deste envio específico (além do inquilino e dos
// signatários fixos, que entram sempre).
const enviarParaClicksign = async (contratoId, signatariosExtras = [], autor) => {

  const contrato = await buscarPorId(contratoId);

  if (!contrato) {
    throw new Error('Contrato não encontrado.');
  }

  if (contrato.clicksignEnvelopeId) {
    throw new Error('Este contrato já foi enviado à Clicksign.');
  }

  const { templateKey } = await ClicksignApiV3.obterConfig();

  if (!templateKey) {
    throw new Error('Nenhum modelo da Clicksign configurado. Configure a "Chave do Modelo" em Configurações > Clicksign.');
  }

  const dadosModelo = montarDadosModeloClicksign(contrato);

  const envelopeId = await ClicksignApiV3.criarEnvelope(`Contrato - ${contrato.inquilino.nome}`);

  if (!envelopeId) {
    throw new Error('Não foi possível criar o envelope na Clicksign.');
  }

  const documentId = await ClicksignApiV3.criarDocumentoDeModelo(
    envelopeId,
    templateKey,
    dadosModelo,
    // A Clicksign exige extensão .docx pro filename de documento gerado
    // por Modelo (o Modelo em si é um .docx com {{placeholders}}) --
    // usar .pdf aqui é rejeitado com "filename não está em um formato
    // válido". O arquivo final que os signatários recebem/assinam
    // continua sendo processado normalmente pela Clicksign.
    `Contrato-${slugificarNomeArquivo(contrato.inquilino.nome)}.docx`
  );

  if (!documentId) {
    throw new Error('Não foi possível gerar o documento a partir do modelo.');
  }

  const signatariosFixos = await signatarioFixoService.listarAtivos();

  // Só o inquilino leva telefone (liga o WhatsApp nativo da Clicksign
  // pra ele, ver comentário em adicionarSignatario) -- signatário fixo
  // (representante da empresa) não tem telefone cadastrado nesse
  // modelo, continua recebendo só por e-mail, como sempre.
  const listaSignatarios = [
    { nome: contrato.inquilino.nome, email: contrato.inquilino.email, telefone: contrato.inquilino.telefone, ehInquilino: true },
    ...signatariosFixos.map((s) => ({ nome: s.nome, email: s.email, papel: s.signAs })),
    ...signatariosExtras.filter((s) => s?.nome && s?.email),
  ];

  // Validação extra do INQUILINO na hora de assinar (foto do documento
  // oficial e/ou selfie) -- configurável em Clicksign > Token, pedido
  // do usuário em 04/12/2026 ("inquilino só recebia o contrato sem
  // validar documento"). Nunca aplica pro signatário fixo (empresa).
  const { verificacaoInquilino } = await ClicksignApiV3.obterConfig();

  const AUTHS_EXTRAS_POR_NIVEL = {
    official_document: ["official_document"],
    selfie_document: ["official_document", "selfie"],
  };

  for (const signatario of listaSignatarios) {

    try {

      // "observador" não é um signatário de verdade -- é só alguém que
      // recebe cópia/notificação do envelope, sem nenhum requirement
      // (nunca precisa abrir nem assinar nada). Diferente de "witness"
      // (testemunha), que continua sendo signer e precisa autenticar.
      if (signatario.papel === "observador") {
        await ClicksignApiV3.adicionarObservador(envelopeId, signatario);
        continue;
      }

      const signerId = await ClicksignApiV3.adicionarSignatario(envelopeId, signatario);

      if (signerId) {

        const authsExtras = signatario.ehInquilino
          ? (AUTHS_EXTRAS_POR_NIVEL[verificacaoInquilino] || [])
          : [];

        await ClicksignApiV3.criarRequisitosAssinatura(envelopeId, documentId, signerId, signatario.papel || "sign", authsExtras);

      }

    } catch (erroSignatario) {
      console.error(`Erro ao adicionar signatário "${signatario.nome}" ao envelope ${envelopeId}:`, erroSignatario.message);
    }

  }

  await ClicksignApiV3.ativarEnvelope(envelopeId);
  await ClicksignApiV3.enviarNotificacoes(envelopeId);

  await prisma.contrato.update({
    where: { id: contrato.id },
    data: {
      clicksignEnvelopeId: envelopeId,
      clicksignDocumentKey: documentId,
      clicksignEnviadoEm: new Date(),
    },
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "CLICKSIGN",
    acao: "ENVIAR_ENVELOPE",
    descricao: `Contrato de "${contrato.inquilino.nome}" enviado à Clicksign por ${autor?.nome || "Sistema"} (envelope ${envelopeId}).`
  });

  await notificacaoService.criar({
    origem: 'CLICKSIGN',
    titulo: 'Contrato enviado para assinatura',
    mensagem: await notificacaoService.renderizarMensagem(
      'CONTRATO_ASSINATURA',
      { inquilino: contrato.inquilino.nome, situacao: 'enviado para assinatura' },
      `Contrato de ${contrato.inquilino.nome} foi enviado à Clicksign para assinatura.`
    ),
    link: `/contratos/${contrato.id}`
  });

  return { envelopeId, documentId };

};

// Aditivo de valor -- pedido do usuário em 10/12/2026: botão manual (o
// usuário escolheu "Botão manual" explicitamente, não automático na
// edição do valor) que gera um documento de aditivo e manda pra
// assinatura, usando um Modelo separado (menor que o contrato inteiro)
// configurado em Configurações > Clicksign. valorAluguel do Contrato já
// é atualizado aqui mesmo (não espera a assinatura voltar) -- o
// ContratoAditivo criado é o histórico/rastro de quando e por quanto
// mudou, e guarda o envelope da Clicksign.
const gerarAditivoClicksign = async (contratoId, valorNovo, autor) => {

  const contrato = await buscarPorId(contratoId);

  if (!contrato) {
    throw new Error('Contrato não encontrado.');
  }

  const valor = Number(valorNovo);

  if (!Number.isFinite(valor) || valor <= 0) {
    throw new Error('Informe um valor válido pro aditivo.');
  }

  const { aditivoTemplateKey } = await ClicksignApiV3.obterConfig();

  if (!aditivoTemplateKey) {
    throw new Error('Nenhum modelo de Aditivo configurado. Configure a "Chave do Modelo de Aditivo" em Configurações > Clicksign.');
  }

  const valorAnterior = contrato.valorAluguel;

  const dadosModelo = {
    ...montarDadosModeloClicksign(contrato),
    aditivo_valor_anterior: formatarMoeda(valorAnterior),
    aditivo_valor_novo: formatarMoeda(valor),
    aditivo_data: formatarDataExtensa(new Date()),
  };

  const envelopeId = await ClicksignApiV3.criarEnvelope(`Aditivo - ${contrato.inquilino.nome}`);

  if (!envelopeId) {
    throw new Error('Não foi possível criar o envelope na Clicksign.');
  }

  const documentId = await ClicksignApiV3.criarDocumentoDeModelo(
    envelopeId,
    aditivoTemplateKey,
    dadosModelo,
    `Aditivo-${slugificarNomeArquivo(contrato.inquilino.nome)}.docx`
  );

  if (!documentId) {
    throw new Error('Não foi possível gerar o documento a partir do modelo de aditivo.');
  }

  const signatariosFixos = await signatarioFixoService.listarAtivos();

  const listaSignatarios = [
    { nome: contrato.inquilino.nome, email: contrato.inquilino.email, telefone: contrato.inquilino.telefone, ehInquilino: true },
    ...signatariosFixos.map((s) => ({ nome: s.nome, email: s.email, papel: s.signAs })),
  ];

  const { verificacaoInquilino } = await ClicksignApiV3.obterConfig();

  const AUTHS_EXTRAS_POR_NIVEL = {
    official_document: ["official_document"],
    selfie_document: ["official_document", "selfie"],
  };

  for (const signatario of listaSignatarios) {

    try {

      if (signatario.papel === "observador") {
        await ClicksignApiV3.adicionarObservador(envelopeId, signatario);
        continue;
      }

      const signerId = await ClicksignApiV3.adicionarSignatario(envelopeId, signatario);

      if (signerId) {

        const authsExtras = signatario.ehInquilino
          ? (AUTHS_EXTRAS_POR_NIVEL[verificacaoInquilino] || [])
          : [];

        await ClicksignApiV3.criarRequisitosAssinatura(envelopeId, documentId, signerId, signatario.papel || "sign", authsExtras);

      }

    } catch (erroSignatario) {
      console.error(`Erro ao adicionar signatário "${signatario.nome}" ao envelope de aditivo ${envelopeId}:`, erroSignatario.message);
    }

  }

  await ClicksignApiV3.ativarEnvelope(envelopeId);
  await ClicksignApiV3.enviarNotificacoes(envelopeId);

  await prisma.contrato.update({
    where: { id: contrato.id },
    data: { valorAluguel: valor },
  });

  const aditivo = await prisma.contratoAditivo.create({
    data: {
      contratoId: contrato.id,
      valorAnterior,
      valorNovo: valor,
      clicksignEnvelopeId: envelopeId,
      clicksignDocumentKey: documentId,
      clicksignEnviadoEm: new Date(),
      criadoPorId: autor?.id || null,
      criadoPorNome: autor?.nome || "Sistema",
    },
  });

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "CONTRATOS",
    registroId: contrato.id,
    acao: "GERAR_ADITIVO",
    valorAnterior: { valorAluguel: valorAnterior },
    valorNovo: { valorAluguel: valor },
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "CLICKSIGN",
    acao: "ENVIAR_ADITIVO",
    descricao: `Aditivo de valor do contrato de "${contrato.inquilino.nome}" gerado por ${autor?.nome || "Sistema"} (R$ ${valorAnterior} -> R$ ${valor}, envelope ${envelopeId}).`
  });

  await notificacaoService.criar({
    origem: 'CLICKSIGN',
    titulo: 'Aditivo enviado para assinatura',
    mensagem: await notificacaoService.renderizarMensagem(
      'CONTRATO_ASSINATURA',
      { inquilino: contrato.inquilino.nome, situacao: 'recebeu um aditivo de valor enviado para assinatura' },
      `Aditivo de valor do contrato de ${contrato.inquilino.nome} foi enviado à Clicksign para assinatura.`
    ),
    link: `/contratos/${contrato.id}`
  });

  return aditivo;

};

const listarAditivos = (contratoId) => {
  return prisma.contratoAditivo.findMany({
    where: { contratoId },
    orderBy: { createdAt: 'desc' },
  });
};

// Caminho dedicado e mínimo só pra corrigir o Dia de Vencimento --
// criado em 30/11/2026 depois de tentativas via "Editar Contrato"
// (atualizar() normal) falharem sem deixar rastro nenhum (nem
// auditoria, nem erro visível) pro usuário. Sem toda a validação de
// Campos Obrigatórios/demais campos do form inteiro -- só confere o
// essencial e grava, com log em cada passo pra nunca mais falhar em
// silêncio.
const ajustarVencimento = async (id, novoDia, autor) => {

  console.log(`[ajustarVencimento] início -- contrato=${id} novoDia=${novoDia} autor=${autor?.nome || "desconhecido"}`);

  const dia = Number(novoDia);

  if (!Number.isInteger(dia) || dia < 1 || dia > 31) {
    throw new Error("Dia de vencimento inválido -- precisa ser um número inteiro entre 1 e 31.");
  }

  const anterior = await prisma.contrato.findUnique({ where: { id } });

  if (!anterior) {
    throw new Error("Contrato não encontrado.");
  }

  console.log(`[ajustarVencimento] contrato encontrado -- diaVencimento atual=${anterior.diaVencimento}`);

  const contrato = await prisma.contrato.update({
    where: { id },
    data: { diaVencimento: dia },
  });

  console.log(`[ajustarVencimento] update no banco OK -- diaVencimento agora=${contrato.diaVencimento}`);

  // Regra imutável (pedido do usuário em 18/12/2026): a receita de
  // Aluguel ainda em aberto (PENDENTE/ATRASADA) desse contrato tem que
  // vencer no dia que estiver cadastrado AGORA no contrato, nunca num
  // dia congelado de quando ela foi criada. Sem isso, ajustar o dia de
  // vencimento aqui não tinha efeito nenhum na próxima cobrança --
  // só valia pra uma que o job de recorrência ainda nem tinha gerado.
  // Só mexe em receita que ainda não foi paga/cancelada; a sincronização
  // com o banco (Asaas, se já enviada) já é feita sozinha dentro de
  // receitaService.atualizar.
  const receitasAbertas = await prisma.receita.findMany({
    where: {
      contratoId: id,
      categoria: "Aluguel",
      status: { in: ["PENDENTE", "ATRASADA"] },
      vencimento: { not: null },
    },
  });

  let receitasAtualizadas = 0;

  for (const receitaAberta of receitasAbertas) {

    const anoVencimento = receitaAberta.vencimento.getFullYear();
    const mesVencimento = receitaAberta.vencimento.getMonth();
    const ultimoDiaDoMes = new Date(anoVencimento, mesVencimento + 1, 0).getDate();
    const novoDiaClampado = Math.min(dia, ultimoDiaDoMes);

    // Sem deslocamento por dia útil aqui -- vencimento é sempre o dia
    // puro do contrato, mesmo caindo em fim de semana/feriado (ver
    // cobrancaRecorrenteService.js, mesmo esclarecimento de 30/12/2026).
    const novoVencimento = new Date(anoVencimento, mesVencimento, novoDiaClampado);

    if (novoVencimento.getTime() === receitaAberta.vencimento.getTime()) continue;

    try {
      await receitaService.atualizar(receitaAberta.id, { vencimento: novoVencimento }, autor);
      receitasAtualizadas++;
      console.log(`[ajustarVencimento] receita ${receitaAberta.id} ajustada pro novo dia -- vencimento agora=${novoVencimento.toISOString()}`);
    } catch (erroReceita) {
      console.error(`[ajustarVencimento] falha ao ajustar receita ${receitaAberta.id}:`, erroReceita.message);
    }

  }

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "CONTRATOS",
    registroId: contrato.id,
    acao: "ATUALIZAR",
    valorAnterior: { diaVencimento: anterior.diaVencimento },
    valorNovo: { diaVencimento: contrato.diaVencimento },
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "CONTRATOS",
    acao: "ATUALIZAR",
    descricao: `Dia de vencimento do contrato ${contrato.id} alterado de ${anterior.diaVencimento} para ${contrato.diaVencimento} por ${autor?.nome || "Sistema"}${receitasAtualizadas > 0 ? ` (${receitasAtualizadas} receita(s) em aberto também ajustada(s))` : ""}.`,
  });

  console.log(`[ajustarVencimento] concluído com sucesso -- contrato=${id}`);

  return { ...contrato, receitasAtualizadas };

};

module.exports = {
  listar,
  listarEnviadosClicksign,
  buscarPorId,
  criar,
  atualizar,
  remover,
  encerrar,
  reativar,
  renovar,
  anexarArquivo,
  notificarSeVencimentoProximo,
  enviarParaClicksign,
  gerarAditivoClicksign,
  listarAditivos,
  ajustarVencimento,
};