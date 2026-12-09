const prisma = require("../config/prisma");

/*
  Histórico de conversas do "Pergunte ao VIME" -- SEMPRE pessoal, nunca
  compartilhado entre usuários (nem entre quem vê o sistema inteiro,
  tipo Administrador): cada um só vê, abre e apaga as PRÓPRIAS
  conversas. Antes era compartilhado por empresa (igual ao resto do
  sistema, ver escopoLocador.js), mas o usuário reportou em 09/12/2026
  ver no próprio histórico (como admin) uma conversa de outro usuário
  (HEBERT) -- vazamento de dado privado entre contas, corrigido pra
  nunca mais acontecer, não importa o cargo/permissão de quem está
  logado.
*/

const escopoUsuarioConversa = (usuario) => ({ usuarioId: usuario.id });

// Só as últimas N mensagens entram no prompt a cada pergunta nova --
// controla custo/tamanho sem perder o contexto recente da conversa.
const LIMITE_HISTORICO_MENSAGENS = 20;
const LIMITE_TITULO = 60;

function gerarTitulo(mensagem) {
  const limpa = mensagem.trim().replace(/\s+/g, " ");
  return limpa.length > LIMITE_TITULO ? `${limpa.slice(0, LIMITE_TITULO)}...` : limpa;
}

async function listarConversas(usuario, { busca } = {}) {

  return prisma.sabadoConversa.findMany({
    where: {
      ...escopoUsuarioConversa(usuario),
      ...(busca ? { titulo: { contains: busca, mode: "insensitive" } } : {}),
    },
    orderBy: { updatedAt: "desc" },
    take: 50,
    select: {
      id: true,
      titulo: true,
      updatedAt: true,
      createdAt: true,
      usuarioId: true,
    },
  });

}

async function buscarConversa(usuario, id) {

  const conversa = await prisma.sabadoConversa.findFirst({
    where: { id, ...escopoUsuarioConversa(usuario) },
    include: { mensagens: { orderBy: { createdAt: "asc" } } },
  });

  if (!conversa) throw new Error("Conversa não encontrada.");

  return conversa;

}

async function obterOuCriarConversa(usuario, conversaId, primeiraMensagem) {

  if (conversaId) {

    const existente = await prisma.sabadoConversa.findFirst({
      where: { id: conversaId, ...escopoUsuarioConversa(usuario) },
    });

    if (!existente) throw new Error("Conversa não encontrada.");

    return existente;

  }

  return prisma.sabadoConversa.create({
    data: {
      usuarioId: usuario.id,
      locadorId: usuario.locadorId || null,
      titulo: gerarTitulo(primeiraMensagem),
    },
  });

}

// Devolve em ordem cronológica (mais antiga primeiro) -- mas limitando
// às N mais RECENTES, por isso busca decrescente e inverte depois.
async function mensagensDaConversa(conversaId) {

  const mensagens = await prisma.sabadoMensagem.findMany({
    where: { conversaId },
    orderBy: { createdAt: "desc" },
    take: LIMITE_HISTORICO_MENSAGENS,
  });

  return mensagens.reverse();

}

async function salvarMensagem(conversaId, role, conteudo) {

  await prisma.$transaction([
    prisma.sabadoMensagem.create({ data: { conversaId, role, conteudo } }),
    prisma.sabadoConversa.update({ where: { id: conversaId }, data: { updatedAt: new Date() } }),
  ]);

}

async function excluirConversa(usuario, id) {

  const resultado = await prisma.sabadoConversa.deleteMany({
    where: { id, usuarioId: usuario.id },
  });

  if (resultado.count === 0) throw new Error("Conversa não encontrada.");

}

module.exports = {
  listarConversas,
  buscarConversa,
  obterOuCriarConversa,
  mensagensDaConversa,
  salvarMensagem,
  excluirConversa,
};
