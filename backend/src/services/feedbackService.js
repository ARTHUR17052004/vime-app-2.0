const prisma = require('../config/prisma');

const logService = require('./logService');
const notificacaoService = require('./notificacaoService');
const { filtroFeedback } = require('../utils/escopoLocador');

const CATEGORIAS_VALIDAS = [
  'MANUTENCAO',
  'LIMPEZA',
  'BARULHO',
  'SEGURANCA',
  'ATENDIMENTO',
  'OUTROS',
];

// Rota pública (QR Code fixo por kitnet) -- sem autenticação, então só
// devolve o mínimo necessário pra identificar a kitnet na tela de
// envio (nunca dados sensíveis de inquilino/contrato).
const buscarKitnetPublico = async (kitnetId) => {

  const kitnet = await prisma.kitnet.findUnique({
    where: { id: kitnetId },
    select: {
      id: true,
      numero: true,
      nome: true,
      unidade: { select: { nome: true } },
    },
  });

  return kitnet;

};

const criarPublico = async ({ kitnetId, categoria, descricao, nomeInformado, contatoInformado }) => {

  if (!kitnetId) {
    throw new Error('Kitnet não informada.');
  }

  if (!categoria || !CATEGORIAS_VALIDAS.includes(categoria)) {
    throw new Error('Selecione uma categoria válida.');
  }

  if (!descricao || !descricao.trim()) {
    throw new Error('Escreva uma descrição do problema.');
  }

  const kitnet = await prisma.kitnet.findUnique({
    where: { id: kitnetId },
    include: { unidade: true },
  });

  if (!kitnet) {
    throw new Error('Kitnet não encontrada.');
  }

  const feedback = await prisma.feedbackInquilino.create({
    data: {
      kitnetId,
      locadorId: kitnet.unidade?.locadorId || null,
      categoria,
      descricao: descricao.trim(),
      nomeInformado: nomeInformado?.trim() || null,
      contatoInformado: contatoInformado?.trim() || null,
    },
  });

  await notificacaoService.criar({
    origem: 'FEEDBACK',
    titulo: 'Novo feedback de inquilino',
    mensagem: await notificacaoService.renderizarMensagem(
      'FEEDBACK_NOVO',
      { kitnet: kitnet.numero || kitnet.nome || '', categoria },
      `Novo feedback da kitnet ${kitnet.numero || kitnet.nome || ''} -- categoria: ${categoria}.`
    ),
    link: `/feedbacks`,
    locadorId: kitnet.unidade?.locadorId || null,
  });

  return feedback;

};

const listar = (usuario) => {
  return prisma.feedbackInquilino.findMany({
    where: filtroFeedback(usuario),
    include: {
      kitnet: { select: { numero: true, nome: true, unidade: { select: { nome: true } } } },
    },
    orderBy: { createdAt: 'desc' },
  });
};

const atualizarStatus = async (id, status, autor) => {

  const STATUS_VALIDOS = ['NOVO', 'LIDO', 'RESOLVIDO'];

  if (!STATUS_VALIDOS.includes(status)) {
    throw new Error('Status inválido.');
  }

  const feedback = await prisma.feedbackInquilino.update({
    where: { id },
    data: { status },
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || 'Sistema',
    modulo: 'FEEDBACKS',
    acao: 'CLASSIFICAR',
    descricao: `Feedback ${id} marcado como ${status} por ${autor?.nome || 'Sistema'}.`,
  });

  return feedback;

};

const remover = async (id, autor) => {

  await prisma.feedbackInquilino.delete({ where: { id } });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || 'Sistema',
    modulo: 'FEEDBACKS',
    acao: 'EXCLUIR',
    descricao: `Feedback ${id} excluído por ${autor?.nome || 'Sistema'}.`,
  });

};

module.exports = {
  CATEGORIAS_VALIDAS,
  buscarKitnetPublico,
  criarPublico,
  listar,
  atualizarStatus,
  remover,
};
