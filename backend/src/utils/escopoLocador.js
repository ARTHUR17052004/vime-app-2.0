// Usuário sem locadorId (ou "Todos" escolhido no cadastro) enxerga o
// sistema inteiro -- comportamento de sempre. Com um locador definido,
// cada listagem abaixo devolve só o que pertence a esse locador.
// `usuario` aqui é sempre `req.usuario` (payload do JWT).

const filtroUnidade = (usuario) => {
  if (!usuario?.locadorId) return {};
  return { locadorId: usuario.locadorId };
};

const filtroKitnet = (usuario) => {
  if (!usuario?.locadorId) return {};
  return { unidade: { locadorId: usuario.locadorId } };
};

const filtroContrato = (usuario) => {
  if (!usuario?.locadorId) return {};
  return { locadorId: usuario.locadorId };
};

const filtroInquilino = (usuario) => {
  if (!usuario?.locadorId) return {};
  return { kitnet: { unidade: { locadorId: usuario.locadorId } } };
};

// Receita pode vir presa a um Contrato OU direto a um Inquilino (sem
// contrato formal) -- as duas pontas levam ao locador por um caminho
// diferente, então checa as duas. Uma receita totalmente avulsa (sem
// contrato nem inquilino) não bate em nenhuma delas e fica de fora,
// que é o esperado pra quem só pode ver um locador específico.
const filtroReceita = (usuario) => {
  if (!usuario?.locadorId) return {};
  return {
    OR: [
      { locadorId: usuario.locadorId },
      { contrato: { locadorId: usuario.locadorId } },
      { inquilino: { kitnet: { unidade: { locadorId: usuario.locadorId } } } },
    ],
  };
};

const filtroDespesa = (usuario) => {
  if (!usuario?.locadorId) return {};
  return { unidade: { locadorId: usuario.locadorId } };
};

// Vistoria pode estar presa direto numa Unidade OU numa Kitnet (os
// dois são opcionais e independentes) -- checa os dois caminhos. Uma
// vistoria "Geral" (unidadeId E kitnetId nulos) não bate em nenhum dos
// dois -- ela só liga numa Unidade indiretamente, através das missões
// (VistoriaMissao, uma por residência). Sem esse terceiro caminho, um
// usuário restrito por locador nunca batia o dono(a) de uma vistoria
// Geral e caía sempre em 404 em qualquer rota com :id (detalhe, fotos,
// concluir missão etc) -- bug relatado em 14/12/2026 (Hebert sem ver
// fotos de vistoria nenhuma na aba Realizadas).
const filtroVistoria = (usuario) => {
  if (!usuario?.locadorId) return {};
  return {
    OR: [
      { unidade: { locadorId: usuario.locadorId } },
      { kitnet: { unidade: { locadorId: usuario.locadorId } } },
      { missoes: { some: { unidade: { locadorId: usuario.locadorId } } } },
    ],
  };
};

// Solicitação não liga a kitnet: vale o locador de quem criou (gravado na
// criação) ou a própria autoria. O aprovador fixo de Solicitações por
// WhatsApp (ver authMiddleware.js e solicitacaoService.js) também precisa
// enxergar as solicitações SEM locador (locadorId null) que caem pra ele,
// mesmo tendo um locadorId próprio no cadastro -- sem essa terceira
// condição, a solicitação chegava por WhatsApp mas sumia da tela dele
// (bug relatado pelo usuário em 18/12/2026, HEBERT sem ver a solicitação
// nº 00001).
const filtroSolicitacao = (usuario) => {
  if (!usuario?.locadorId) return {};
  const condicoes = [{ locadorId: usuario.locadorId }, { criadoPorId: usuario.id }];
  if (usuario.aprovadorFixoSolicitacao) condicoes.push({ locadorId: null });
  return { OR: condicoes };
};

// locadorId já vem gravado direto no FeedbackInquilino (resolvido a
// partir da kitnet na criação), sem precisar de join.
const filtroFeedback = (usuario) => {
  if (!usuario?.locadorId) return {};
  return { locadorId: usuario.locadorId };
};

module.exports = {
  filtroSolicitacao,
  filtroUnidade,
  filtroKitnet,
  filtroContrato,
  filtroInquilino,
  filtroReceita,
  filtroDespesa,
  filtroVistoria,
  filtroFeedback,
};
