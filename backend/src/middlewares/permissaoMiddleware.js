const prisma = require("../config/prisma");
const bcrypt = require("bcryptjs");

const temPermissao = async (usuario, chave) => {

  if (!usuario) return false;

  if (usuario.perfil === "ADMINISTRADOR") return true;

  // Busca por id (sempre exato) sempre que possível. Buscar por nome
  // quebra se o nome do Perfil tiver espaço sobrando (ex.: "GERENCIA "
  // cadastrado com espaço no fim) -- bug real encontrado em 25/11/2026:
  // a Mariana (perfil GERENCIA) ficou sem nenhuma permissão porque
  // authMiddleware guarda o nome JÁ sem espaço (perfilSemEspaco), e
  // essa busca por nome exigia bater com o nome crú do banco, que tinha
  // o espaço -- nunca encontrava o Perfil e caía no fallback de [].
  const perfil = usuario.perfilId
    ? await prisma.perfil.findUnique({ where: { id: usuario.perfilId } })
    : await prisma.perfil.findFirst({ where: { nome: usuario.perfil } });

  const permissoes = perfil?.permissoes || [];

  return permissoes.includes(chave);

};

const permissaoMiddleware = (chave) => {

  return async (req, res, next) => {

    if (!req.usuario) {
      return res.status(401).json({
        success: false,
        message: "Usuário não autenticado.",
      });
    }

    try {

      const permitido = await temPermissao(req.usuario, chave);

      if (!permitido) {
        return res.status(403).json({
          success: false,
          message: "Você não tem permissão para realizar esta ação.",
        });
      }

      return next();

    } catch (error) {

      console.error(error);

      return res.status(500).json({
        success: false,
        message: "Erro ao verificar permissão.",
      });

    }

  };

};

// Confirmar que uma receita/despesa foi paga é um ponto sensível (é
// literalmente dizer "o dinheiro entrou/saiu") -- quem só tem
// financeiro.editar não pode sozinho fazer isso, precisa também de
// financeiro.marcarPago. Só entra em ação quando o pedido tenta
// DEIXAR o registro como PAGO/PAGA; editar qualquer outro campo (ou
// mudar pra outro status) segue exigindo só financeiro.editar, como
// já era.
const exigirPermissaoParaMarcarPago = async (req, res, next) => {

  const statusNovo = String(req.body?.status || "").toUpperCase();

  if (statusNovo !== "PAGO" && statusNovo !== "PAGA") {
    return next();
  }

  try {

    const permitido = await temPermissao(req.usuario, "financeiro.marcarPago");

    if (!permitido) {
      return res.status(403).json({
        success: false,
        message: "Você não tem permissão para marcar isso como pago.",
      });
    }

    return next();

  } catch (error) {

    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Erro ao verificar permissão.",
    });

  }

};

// Editar uma cobrança já lançada é sensível (afeta o que o inquilino
// vê/paga de verdade) -- pedido explícito pra travar QUALQUER edição
// com permissão própria ("financeiro.editarValor", separada de
// "financeiro.editar") + motivo + a senha de quem está editando (re-
// autenticação: confirma que é mesmo essa pessoa no teclado, não
// alguém que pegou a sessão já aberta). Começou só travando mudança de
// VALOR, mas o pedido depois foi "pra qualquer edição" -- por isso o
// gatilho agora é "veio do formulário de Editar" (reconhecido por
// trazer descrição/categoria/vencimento junto, campos que as ações
// rápidas de um clique só -- marcar pago, fixar, enviar pro histórico,
// ativar recorrência -- nunca mandam sozinhas) em vez de só "o valor
// mudou". Essas ações rápidas continuam sem pedir senha, de propósito.
const exigirConfirmacaoEdicaoValor = async (req, res, next) => {

  const vemDoFormularioDeEditar =
    req.body?.descricao !== undefined ||
    req.body?.categoria !== undefined ||
    req.body?.vencimento !== undefined ||
    req.body?.valor !== undefined;

  if (!vemDoFormularioDeEditar || !req.params?.id) {
    return next();
  }

  try {

    const receita = await prisma.receita.findUnique({
      where: { id: req.params.id },
      select: { id: true },
    });

    // Receita não encontrada -- deixa o controller tratar o 404 normal.
    if (!receita) return next();

    const permitido = await temPermissao(req.usuario, "financeiro.editarValor");

    if (!permitido) {
      return res.status(403).json({
        success: false,
        message: "Você não tem permissão para editar esta cobrança.",
      });
    }

    if (!String(req.body.motivoEdicaoValor || "").trim()) {
      return res.status(400).json({
        success: false,
        message: "Digite o motivo da edição.",
      });
    }

    if (!req.body.senhaConfirmacao) {
      return res.status(400).json({
        success: false,
        message: "Digite sua senha para confirmar a edição.",
      });
    }

    const usuario = await prisma.usuario.findUnique({
      where: { id: req.usuario.id },
    });

    const senhaValida =
      usuario && (await bcrypt.compare(req.body.senhaConfirmacao, usuario.senha));

    if (!senhaValida) {
      return res.status(403).json({
        success: false,
        message: "Senha incorreta.",
      });
    }

    return next();

  } catch (error) {

    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Erro ao verificar a edição.",
    });

  }

};

// Mudar o dia de vencimento de um Contrato não é só um detalhe de
// exibição -- é o campo que a geração automática mensal de cobrança
// usa pra todo mês seguinte (ver cobrancaRecorrenteService.gerarCobrancaParaContrato,
// `contrato.diaVencimento`), então editar isso sem perceber desloca a
// data de vencimento de TODO aluguel futuro desse contrato, não só da
// cobrança do mês. Pedido do usuário em 25/11/2026, com medo de uma
// edição por engano gerar cobrança futura com data errada. Exige senha
// (re-autenticação) na edição, com a mensagem já explicando o motivo --
// sem motivo escrito nem permissão própria (diferente de
// exigirConfirmacaoEdicaoValor/Exclusao), só a confirmação em si.
const exigirConfirmacaoEdicaoVencimentoContrato = async (req, res, next) => {

  if (req.body?.diaVencimento === undefined || !req.params?.id) {
    return next();
  }

  try {

    const contrato = await prisma.contrato.findUnique({
      where: { id: req.params.id },
      select: { diaVencimento: true },
    });

    // Contrato não encontrado, ou reenviando o mesmo dia de sempre
    // (formulário de Editar manda o valor atual de volta junto) --
    // nada realmente mudando, não trava.
    if (!contrato || Number(req.body.diaVencimento) === contrato.diaVencimento) {
      return next();
    }

    if (!req.body.senhaConfirmacao) {
      return res.status(400).json({
        success: false,
        message:
          "Mudar o dia de vencimento do contrato altera a data de todas as próximas cobranças geradas automaticamente, não só da atual. Digite sua senha pra confirmar.",
      });
    }

    const usuario = await prisma.usuario.findUnique({
      where: { id: req.usuario.id },
    });

    const senhaValida =
      usuario && (await bcrypt.compare(req.body.senhaConfirmacao, usuario.senha));

    if (!senhaValida) {
      return res.status(403).json({
        success: false,
        message: "Senha incorreta.",
      });
    }

    return next();

  } catch (error) {

    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Erro ao verificar a edição do dia de vencimento.",
    });

  }

};

// Gerar um Aditivo de valor muda o valorAluguel do contrato NA HORA
// (ver contratoService.gerarAditivoClicksign) e já dispara um documento
// de verdade pra assinatura do inquilino -- sempre exige senha, sem
// exceção de "mandou o mesmo valor de novo" (diferente de
// exigirConfirmacaoEdicaoVencimentoContrato), já que cada clique gera um
// aditivo e um envelope novos na Clicksign.
// Reajuste em massa muda o valor do aluguel de várias kitnets de uma vez
// só (e propaga pro contrato ATIVO + receitas pendentes de cada uma) --
// sempre exige senha, mesmo padrão do Aditivo acima.
const exigirConfirmacaoReajusteKitnets = async (req, res, next) => {

  if (!req.body?.senhaConfirmacao) {
    return res.status(400).json({
      success: false,
      message: "Reajuste em massa muda o valor do aluguel de várias kitnets de uma vez. Digite sua senha pra confirmar.",
    });
  }

  try {

    const usuario = await prisma.usuario.findUnique({
      where: { id: req.usuario.id },
    });

    const senhaValida =
      usuario && (await bcrypt.compare(req.body.senhaConfirmacao, usuario.senha));

    if (!senhaValida) {
      return res.status(403).json({
        success: false,
        message: "Senha incorreta.",
      });
    }

    return next();

  } catch (error) {

    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Erro ao validar a senha.",
    });

  }

};

const exigirConfirmacaoAditivo = async (req, res, next) => {

  if (!req.body?.senhaConfirmacao) {
    return res.status(400).json({
      success: false,
      message: "Gerar o aditivo muda o valor do aluguel do contrato e envia um documento pra assinatura do inquilino. Digite sua senha pra confirmar.",
    });
  }

  try {

    const usuario = await prisma.usuario.findUnique({
      where: { id: req.usuario.id },
    });

    const senhaValida =
      usuario && (await bcrypt.compare(req.body.senhaConfirmacao, usuario.senha));

    if (!senhaValida) {
      return res.status(403).json({
        success: false,
        message: "Senha incorreta.",
      });
    }

    return next();

  } catch (error) {

    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Erro ao verificar a confirmação do aditivo.",
    });

  }

};

// "Em aberto" (já enviada ao banco, aguardando o inquilino pagar) e
// "Pendente ainda não enviada ao banco" são as duas faces do mesmo
// status no banco de dados (PENDENTE) -- a diferença é só
// gatewayReferencia ter sido preenchido ou não (ver statusReceita.js
// no front, mesma lógica espelhada aqui). Paga e Atrasada já são
// valores de status reais, sem precisar de nenhum campo extra.
const bucketDaReceita = (receita) => {

  if (receita.status === "PAGA" || receita.status === "PAGO") return "Paga";
  if (receita.status === "ATRASADA") return "Atrasada";
  if (receita.status === "PENDENTE" && receita.gatewayReferencia) return "Aberto";
  if (receita.status === "PENDENTE" && !receita.gatewayReferencia) return "PendenteNaoEnviada";

  // Cancelada (ou qualquer status fora dos 4 de cima) não tem permissão
  // própria -- continua coberta pela antiga "financeiro.excluir",
  // genérica, pra nunca ficar sem trava nenhuma.
  return null;

};

// Excluir uma cobrança de vez é tão (ou mais) sensível quanto mudar o
// valor dela -- principalmente depois do apagão de 11/2026 (29
// cobranças duplicadas de aluguel), onde excluir ao invés de cancelar
// teria apagado o rastro da duplicata sem deixar auditoria nenhuma.
// Mesma trava de permissão + motivo + senha (re-autenticação) de
// exigirConfirmacaoEdicaoValor, agora pra exclusão. Pedido do usuário
// em 02/12/2026: separar a permissão por status da receita (Paga,
// Em Aberto, Atrasada, Pendente não enviada ao banco são sensibilidades
// bem diferentes -- excluir uma Paga é bem mais grave que excluir uma
// Pendente que nem foi pro banco ainda).
// Reativar um contrato Encerrado reocupa a kitnet e reativa o inquilino
// de novo -- mesma categoria de "ação sensível" das outras acima.
// Pedido do usuário em 21/12/2026, junto com o botão "Reativar
// Contrato" em si (ver contratoService.reativar).
const exigirConfirmacaoReativarContrato = async (req, res, next) => {

  if (!req.body?.senhaConfirmacao) {
    return res.status(400).json({
      success: false,
      message: "Reativar o contrato reocupa a kitnet e reativa o inquilino de novo. Digite sua senha pra confirmar.",
    });
  }

  try {

    const usuario = await prisma.usuario.findUnique({
      where: { id: req.usuario.id },
    });

    const senhaValida =
      usuario && (await bcrypt.compare(req.body.senhaConfirmacao, usuario.senha));

    if (!senhaValida) {
      return res.status(403).json({
        success: false,
        message: "Senha incorreta.",
      });
    }

    return next();

  } catch (error) {

    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Erro ao verificar a confirmação da reativação.",
    });

  }

};

const exigirConfirmacaoExclusao = async (req, res, next) => {

  try {

    const receita = await prisma.receita.findUnique({ where: { id: req.params.id } });

    if (!receita) {
      return res.status(404).json({ success: false, message: "Receita não encontrada." });
    }

    const bucket = bucketDaReceita(receita);
    const chavePermissao = bucket ? `financeiro.excluir${bucket}` : "financeiro.excluir";

    const permitido = await temPermissao(req.usuario, chavePermissao);

    if (!permitido) {
      return res.status(403).json({
        success: false,
        message: "Você não tem permissão para excluir cobranças nesse status.",
      });
    }

    if (!String(req.body?.motivoExclusao || "").trim()) {
      return res.status(400).json({
        success: false,
        message: "Digite o motivo da exclusão.",
      });
    }

    if (!req.body?.senhaConfirmacao) {
      return res.status(400).json({
        success: false,
        message: "Digite sua senha para confirmar a exclusão.",
      });
    }

    const usuario = await prisma.usuario.findUnique({
      where: { id: req.usuario.id },
    });

    const senhaValida =
      usuario && (await bcrypt.compare(req.body.senhaConfirmacao, usuario.senha));

    if (!senhaValida) {
      return res.status(403).json({
        success: false,
        message: "Senha incorreta.",
      });
    }

    return next();

  } catch (error) {

    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Erro ao verificar a exclusão.",
    });

  }

};

// Motivos fixos pra "quebra de contrato" -- os 3 que o usuário pediu,
// nada de texto livre aqui (a observação é que é livre).
const MOTIVOS_TERMINO_ANTECIPADO = ["ABANDONO", "INADIMPLENCIA", "QUEBRA_DO_INQUILINO"];

// Motivo "calmo" pra encerrar um contrato manualmente antes do dataFim
// sem cair na narrativa de quebra (abandono/inadimplência/quebra do
// inquilino) -- pedido do usuário em 27/11/2026: precisa dar pra
// encerrar normal, sem motivo alarmante. Só aceito onde a rota passar
// `permitirFimNormal: true` pra exigirConfirmacaoTerminoAntecipado
// (hoje só o encerrar de Contrato -- excluir contrato/kitnet/inquilino
// continua exigindo um motivo "de verdade").
const MOTIVO_FIM_NORMAL = "FIM_DE_CONTRATO";

// Motivo "corrigir cadastro" -- diferente dos outros, NÃO é uma
// quebra de contrato de verdade (inquilino não saiu, nada mudou na
// prática): serve pra desfazer um contrato cadastrado errado (kitnet,
// data, inquilino trocado por engano...). Por isso NUNCA chama
// contratoService.encerrar() como os outros motivos -- chama
// contratoService.remover() de verdade, com encerrarOcupacao:false e
// gerarVistoriaEntrega:false (ver exigirConfirmacaoTerminoAntecipado
// abaixo), pra kitnet continuar ocupada e nenhuma vistoria ser gerada.
// Só aceito onde a rota passar `permitirCorrecaoCadastro: true` (hoje
// só excluir Contrato). Pedido do usuário em 17/12/2026.
const MOTIVO_CORRECAO_CADASTRO = "CORRECAO_CADASTRO";

// Classificar uma Receita como inadimplência de verdade (botão
// "Inadimplência" nos 3 pontinhos do Financeiro) -- mesmo motivo fixo +
// observação + senha de exigirConfirmacaoTerminoAntecipado, só que aqui
// é só um registro da RECEITA (não mexe em contrato/kitnet -- isso já
// aconteceu antes, na vistoria de esvaziar kitnet). Reaproveita os
// mesmos 3 motivos pra manter um vocabulário só no sistema inteiro.
const exigirConfirmacaoInadimplencia = async (req, res, next) => {

  try {

    const permitido = await temPermissao(req.usuario, "financeiro.editar");

    if (!permitido) {
      return res.status(403).json({
        success: false,
        message: "Você não tem permissão para classificar inadimplência.",
      });
    }

    const motivo = String(req.body?.motivoInadimplencia || "").toUpperCase();

    if (!MOTIVOS_TERMINO_ANTECIPADO.includes(motivo)) {
      return res.status(400).json({
        success: false,
        message: "Selecione o motivo (Abandono, Inadimplência ou Quebra de Contrato).",
      });
    }

    if (!String(req.body?.observacaoInadimplencia || "").trim()) {
      return res.status(400).json({
        success: false,
        message: "Escreva a observação.",
      });
    }

    if (!req.body?.senhaConfirmacao) {
      return res.status(400).json({
        success: false,
        message: "Digite sua senha para confirmar.",
      });
    }

    const usuario = await prisma.usuario.findUnique({
      where: { id: req.usuario.id },
    });

    const senhaValida =
      usuario && (await bcrypt.compare(req.body.senhaConfirmacao, usuario.senha));

    if (!senhaValida) {
      return res.status(403).json({
        success: false,
        message: "Senha incorreta.",
      });
    }

    req.body.motivoInadimplencia = motivo;

    return next();

  } catch (error) {

    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Erro ao verificar a classificação de inadimplência.",
    });

  }

};

// Negativar o inquilino no Serasa (botão "Enviar ao Serasa" nos 3
// pontinhos do Financeiro) -- ação sensível de verdade (afeta o nome
// da pessoa num birô de crédito), mesma trava de motivo + senha
// (re-autenticação) de exigirConfirmacaoExclusao/Inadimplencia. Pedido
// do usuário em 03/12/2026. Remover do Serasa (desfazer) não passa por
// aqui, de propósito -- reverter um dano já feito é sempre seguro,
// mesmo critério de "ligar disjuntor" não exigir senha enquanto
// "desligar" exige.
const exigirConfirmacaoSerasa = async (req, res, next) => {

  try {

    const permitido = await temPermissao(req.usuario, "financeiro.enviarSerasa");

    if (!permitido) {
      return res.status(403).json({
        success: false,
        message: "Você não tem permissão para enviar cobranças ao Serasa.",
      });
    }

    if (!String(req.body?.motivoSerasa || "").trim()) {
      return res.status(400).json({
        success: false,
        message: "Digite o motivo da negativação.",
      });
    }

    // Pedido do usuário em 03/12/2026: o histórico precisa guardar
    // quanto o provedor/parceiro cobrou pelo SERVIÇO de negativar (não
    // é o valor da dívida do inquilino, que a receita já tem) -- sem
    // número nenhum, fica sem registro de custo pra sempre.
    const taxaServico = Number(req.body?.taxaServicoSerasa);

    if (req.body?.taxaServicoSerasa === undefined || req.body?.taxaServicoSerasa === "" || !Number.isFinite(taxaServico) || taxaServico < 0) {
      return res.status(400).json({
        success: false,
        message: "Digite quanto foi cobrado pelo serviço de negativação (0 se não cobrou nada).",
      });
    }

    if (!req.body?.senhaConfirmacao) {
      return res.status(400).json({
        success: false,
        message: "Digite sua senha para confirmar o envio ao Serasa.",
      });
    }

    const usuario = await prisma.usuario.findUnique({
      where: { id: req.usuario.id },
    });

    const senhaValida =
      usuario && (await bcrypt.compare(req.body.senhaConfirmacao, usuario.senha));

    if (!senhaValida) {
      return res.status(403).json({
        success: false,
        message: "Senha incorreta.",
      });
    }

    req.body.taxaServicoSerasa = taxaServico;

    return next();

  } catch (error) {

    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Erro ao verificar o envio ao Serasa.",
    });

  }

};

// Esvaziar a kitnet (excluir inquilino), excluir o contrato, excluir a
// kitnet, ou encerrar manualmente -- ANTES do dataFim do contrato (o
// ciclo que o sistema já respeita pra fechar sozinho, ver
// contratoService.criar/renovar) -- é sempre quebra de contrato, nunca
// um fim normal. Trava com motivo (fixo) + observação (livre) + senha.
//
// IMPORTANTE: quando confirmado, isso NUNCA deixa a ação original
// (excluir) continuar -- em vez disso, ENCERRA o contrato de verdade
// (contratoService.encerrar, com o motivo/observação gravados) e
// responde direto, sem chamar next(). Kitnet fica vazia, inquilino
// fica inativo, contrato fica ENCERRADO com o motivo visível --
// nada é apagado, pra manter o histórico rastreável (pedido
// explícito: excluir de vez não é a forma certa de registrar uma
// quebra de contrato). Só quando o contrato JÁ chegou no fim (ou não
// tem contrato nenhum pra quebrar) é que next() deixa a ação original
// (exclusão de verdade, ou o encerrar comum) acontecer.
//
// Fábrica porque cada rota resolve o contrato de um jeito diferente
// (direto, ou via Contrato ATIVO do Inquilino/Kitnet sendo excluído) --
// `obterContrato(req)` devolve `{ id, dataFim }` do contrato a
// avaliar/encerrar, ou null se não tiver nenhum.
const exigirConfirmacaoTerminoAntecipado = (obterContrato, opcoes = {}) => async (req, res, next) => {

  try {

    const contrato = await obterContrato(req);

    // Sem contrato pra avaliar, ou o ciclo já realmente acabou -- fim
    // normal, segue sem travar (ação original: exclusão de verdade, ou
    // o próprio encerrar comum).
    if (!contrato?.dataFim || new Date(contrato.dataFim) <= new Date()) {
      return next();
    }

    const motivosAceitos = [
      ...MOTIVOS_TERMINO_ANTECIPADO,
      ...(opcoes.permitirFimNormal ? [MOTIVO_FIM_NORMAL] : []),
      ...(opcoes.permitirCorrecaoCadastro ? [MOTIVO_CORRECAO_CADASTRO] : []),
    ];

    const motivo = String(req.body?.motivoTerminoAntecipado || "").toUpperCase();

    if (!motivosAceitos.includes(motivo)) {

      const partes = ["Abandono", "Inadimplência", "Quebra do inquilino"];
      if (opcoes.permitirFimNormal) partes.unshift("Fim do contrato");
      if (opcoes.permitirCorrecaoCadastro) partes.push("Correção de cadastro");

      return res.status(400).json({
        success: false,
        requerConfirmacaoTerminoAntecipado: true,
        message: `Selecione o motivo (${partes.join(", ")}).`,
      });
    }

    if (!String(req.body?.observacaoTerminoAntecipado || "").trim()) {
      return res.status(400).json({
        success: false,
        requerConfirmacaoTerminoAntecipado: true,
        message: "Escreva a observação.",
      });
    }

    if (!req.body?.senhaConfirmacao) {
      return res.status(400).json({
        success: false,
        requerConfirmacaoTerminoAntecipado: true,
        message: "Digite sua senha para confirmar.",
      });
    }

    const usuario = await prisma.usuario.findUnique({
      where: { id: req.usuario.id },
    });

    const senhaValida =
      usuario && (await bcrypt.compare(req.body.senhaConfirmacao, usuario.senha));

    if (!senhaValida) {
      return res.status(403).json({
        success: false,
        requerConfirmacaoTerminoAntecipado: true,
        message: "Senha incorreta.",
      });
    }

    // "Correção de cadastro" é a única exceção: NÃO conta como quebra
    // de contrato de verdade (ninguém saiu, nada mudou na prática) --
    // deixa a exclusão ORIGINAL continuar (next(), nunca chama
    // encerrar()), só avisando pro controller/serviço de quem chamou
    // (contratoService.remover ou inquilinoService.remover, rota que
    // for) pra não esvaziar kitnet nem gerar vistoria. Genérico de
    // propósito -- funciona tanto pra excluir Contrato quanto excluir
    // Inquilino, sem precisar saber qual dos dois é aqui.
    if (motivo === MOTIVO_CORRECAO_CADASTRO) {

      req.body.encerrarOcupacao = false;
      req.body.gerarVistoriaEntrega = false;
      req.body.motivoExclusao = motivo;
      req.body.observacaoExclusao = req.body.observacaoTerminoAntecipado;

      return next();

    }

    // require() aqui dentro (não no topo do arquivo) só pra não criar
    // um ciclo de require entre os dois módulos.
    const contratoService = require("../services/contratoService");

    // Qualquer outro motivo -- vira um encerrar de verdade, nunca a
    // exclusão original.
    const contratoEncerrado = await contratoService.encerrar(contrato.id, req.usuario, {
      motivoEncerramento: motivo,
      observacaoEncerramento: req.body.observacaoTerminoAntecipado,
      gerarVistoriaEntrega: req.body.gerarVistoriaEntrega,
    });

    return res.json({
      success: true,
      quebraDeContrato: motivo !== MOTIVO_FIM_NORMAL,
      message: motivo === MOTIVO_FIM_NORMAL
        ? "Contrato encerrado."
        : "Contrato encerrado por quebra de contrato.",
      data: contratoEncerrado,
    });

  } catch (error) {

    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Erro ao verificar o encerramento antecipado.",
    });

  }

};

// Libera se o usuário tiver QUALQUER uma das chaves (não todas) --
// usado em "/asaas/transacoes/:id/enviar", que hoje é chamada tanto
// pelo Financeiro (envio avulso/em lote de receitas -- financeiro.editar)
// quanto por Transações (criar e já enviar uma cobrança avulsa --
// asaasTransacoes.enviar/criar).
const permissaoOuMiddleware = (...chaves) => {

  return async (req, res, next) => {

    if (!req.usuario) {
      return res.status(401).json({
        success: false,
        message: "Usuário não autenticado.",
      });
    }

    try {

      for (const chave of chaves) {
        if (await temPermissao(req.usuario, chave)) {
          return next();
        }
      }

      return res.status(403).json({
        success: false,
        message: "Você não tem permissão para realizar esta ação.",
      });

    } catch (error) {

      console.error(error);

      return res.status(500).json({
        success: false,
        message: "Erro ao verificar permissão.",
      });

    }

  };

};

// Desligar o disjuntor de uma kitnet corta energia de verdade pra quem
// mora lá -- mesma categoria de "ação sensível" que exclusão/edição de
// valor (regra do usuário: toda ação sensível pede senha). Ligar de
// volta não exige (reverter é sempre seguro); só desligar.
const exigirConfirmacaoDesligarDisjuntor = async (req, res, next) => {

  try {

    const permitido = await temPermissao(req.usuario, "disjuntores.controlar");

    if (!permitido) {
      return res.status(403).json({
        success: false,
        message: "Você não tem permissão para controlar disjuntores.",
      });
    }

    if (!req.body?.senhaConfirmacao) {
      return res.status(400).json({
        success: false,
        message: "Digite sua senha para confirmar o desligamento.",
      });
    }

    const usuario = await prisma.usuario.findUnique({
      where: { id: req.usuario.id },
    });

    const senhaValida =
      usuario && (await bcrypt.compare(req.body.senhaConfirmacao, usuario.senha));

    if (!senhaValida) {
      return res.status(403).json({
        success: false,
        message: "Senha incorreta.",
      });
    }

    return next();

  } catch (error) {

    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Erro ao verificar o desligamento.",
    });

  }

};

module.exports = permissaoMiddleware;
module.exports.temPermissao = temPermissao;
module.exports.permissaoOuMiddleware = permissaoOuMiddleware;
module.exports.exigirPermissaoParaMarcarPago = exigirPermissaoParaMarcarPago;
module.exports.exigirConfirmacaoEdicaoValor = exigirConfirmacaoEdicaoValor;
module.exports.exigirConfirmacaoEdicaoVencimentoContrato = exigirConfirmacaoEdicaoVencimentoContrato;
module.exports.exigirConfirmacaoAditivo = exigirConfirmacaoAditivo;
module.exports.exigirConfirmacaoReativarContrato = exigirConfirmacaoReativarContrato;
module.exports.exigirConfirmacaoReajusteKitnets = exigirConfirmacaoReajusteKitnets;
module.exports.exigirConfirmacaoExclusao = exigirConfirmacaoExclusao;
module.exports.exigirConfirmacaoTerminoAntecipado = exigirConfirmacaoTerminoAntecipado;
module.exports.exigirConfirmacaoInadimplencia = exigirConfirmacaoInadimplencia;
module.exports.exigirConfirmacaoSerasa = exigirConfirmacaoSerasa;
// Destrancar a fechadura dá acesso físico de verdade a quem está do
// outro lado da porta -- mesma categoria de "ação sensível" que
// desligar o disjuntor (regra do usuário: toda ação sensível pede
// senha). Trancar de volta não exige (reverter é sempre seguro).
const exigirConfirmacaoDestrancarFechadura = async (req, res, next) => {

  try {

    const permitido = await temPermissao(req.usuario, "fechaduras.controlar");

    if (!permitido) {
      return res.status(403).json({
        success: false,
        message: "Você não tem permissão para controlar fechaduras.",
      });
    }

    if (!req.body?.senhaConfirmacao) {
      return res.status(400).json({
        success: false,
        message: "Digite sua senha para confirmar o destravamento.",
      });
    }

    const usuario = await prisma.usuario.findUnique({
      where: { id: req.usuario.id },
    });

    const senhaValida =
      usuario && (await bcrypt.compare(req.body.senhaConfirmacao, usuario.senha));

    if (!senhaValida) {
      return res.status(403).json({
        success: false,
        message: "Senha incorreta.",
      });
    }

    return next();

  } catch (error) {

    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Erro ao verificar o destravamento.",
    });

  }

};

// Excluir uma digital/senha/cartão cadastrado na fechadura é
// irreversível pelo sistema (cadastrar de novo exige ir até o teclado/
// leitor físico) -- mesma categoria de "ação sensível" das outras
// exclusões (regra do usuário: toda ação sensível pede senha).
const exigirConfirmacaoExcluirCredencialFechadura = async (req, res, next) => {

  try {

    const permitido = await temPermissao(req.usuario, "fechaduras.controlar");

    if (!permitido) {
      return res.status(403).json({
        success: false,
        message: "Você não tem permissão para controlar fechaduras.",
      });
    }

    if (!req.body?.senhaConfirmacao) {
      return res.status(400).json({
        success: false,
        message: "Digite sua senha para confirmar a exclusão.",
      });
    }

    const usuario = await prisma.usuario.findUnique({
      where: { id: req.usuario.id },
    });

    const senhaValida =
      usuario && (await bcrypt.compare(req.body.senhaConfirmacao, usuario.senha));

    if (!senhaValida) {
      return res.status(403).json({
        success: false,
        message: "Senha incorreta.",
      });
    }

    return next();

  } catch (error) {

    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Erro ao verificar a exclusão.",
    });

  }

};

// Desativar o acesso de um usuário é reversível e seguro (tipo
// "desligar"/"trancar" -- tirar o acesso de alguém nunca é perigoso),
// só a permissão basta -- e é SÓ anotação no banco (ver
// alterarStatusAcesso no controller: testado ao vivo em 10/12/2026
// que a Tuya não tem bloqueio real nesse modelo de fechadura). ATIVAR
// de volta é o sistema registrando que alguém já foi fisicamente
// cadastrar uma senha/digital nova no teclado -- mesma categoria de
// "destrancar"/"ligar o disjuntor" (dá acesso de verdade pra essa
// pessoa), exige senha (regra do usuário: toda ação sensível pede
// senha).
const exigirConfirmacaoAtivarCredencialFechadura = async (req, res, next) => {

  try {

    const permitido = await temPermissao(req.usuario, "fechaduras.controlar");

    if (!permitido) {
      return res.status(403).json({
        success: false,
        message: "Você não tem permissão para controlar fechaduras.",
      });
    }

    // Desativar não precisa de senha -- só ativar (ver comentário acima).
    if (req.body?.bloqueado === true) {
      return next();
    }

    if (!req.body?.senhaConfirmacao) {
      return res.status(400).json({
        success: false,
        message: "Digite sua senha para confirmar a ativação do acesso.",
      });
    }

    const usuario = await prisma.usuario.findUnique({
      where: { id: req.usuario.id },
    });

    const senhaValida =
      usuario && (await bcrypt.compare(req.body.senhaConfirmacao, usuario.senha));

    if (!senhaValida) {
      return res.status(403).json({
        success: false,
        message: "Senha incorreta.",
      });
    }

    return next();

  } catch (error) {

    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Erro ao verificar a ativação de acesso.",
    });

  }

};

const exigirConfirmacaoExclusaoFeedback = async (req, res, next) => {

  if (!req.body?.senhaConfirmacao) {
    return res.status(400).json({
      success: false,
      message: "Digite sua senha pra confirmar a exclusão do feedback.",
    });
  }

  try {

    const usuario = await prisma.usuario.findUnique({
      where: { id: req.usuario.id },
    });

    const senhaValida =
      usuario && (await bcrypt.compare(req.body.senhaConfirmacao, usuario.senha));

    if (!senhaValida) {
      return res.status(403).json({
        success: false,
        message: "Senha incorreta.",
      });
    }

    return next();

  } catch (error) {

    console.error(error);

    return res.status(500).json({
      success: false,
      message: "Erro ao validar a senha.",
    });

  }

};

module.exports.exigirConfirmacaoExclusaoFeedback = exigirConfirmacaoExclusaoFeedback;
module.exports.exigirConfirmacaoDesligarDisjuntor = exigirConfirmacaoDesligarDisjuntor;
module.exports.exigirConfirmacaoDestrancarFechadura = exigirConfirmacaoDestrancarFechadura;
module.exports.exigirConfirmacaoExcluirCredencialFechadura = exigirConfirmacaoExcluirCredencialFechadura;
module.exports.exigirConfirmacaoAtivarCredencialFechadura = exigirConfirmacaoAtivarCredencialFechadura;
module.exports.MOTIVOS_TERMINO_ANTECIPADO = MOTIVOS_TERMINO_ANTECIPADO;
module.exports.MOTIVO_FIM_NORMAL = MOTIVO_FIM_NORMAL;
module.exports.MOTIVO_CORRECAO_CADASTRO = MOTIVO_CORRECAO_CADASTRO;
