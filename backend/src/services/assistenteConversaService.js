const prisma = require("../config/prisma");

/*
  Histórico de conversas do Assistente Vime -- SEMPRE pessoal, nunca
  compartilhado entre usuários (mesma regra já corrigida no SABADO em
  09/12/2026, ver sabadoConversaService.js): cada um só vê, abre e
  apaga as PRÓPRIAS conversas, não importa o perfil/cargo.
*/

const escopoUsuarioConversa = (usuario) => ({ usuarioId: usuario.id });

const LIMITE_HISTORICO_MENSAGENS = 20;
const LIMITE_TITULO = 60;

function gerarTitulo(mensagem) {
  const limpa = mensagem.trim().replace(/\s+/g, " ");
  return limpa.length > LIMITE_TITULO ? `${limpa.slice(0, LIMITE_TITULO)}...` : limpa;
}

async function listarConversas(usuario, { busca } = {}) {

  return prisma.assistenteConversa.findMany({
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

  const conversa = await prisma.assistenteConversa.findFirst({
    where: { id, ...escopoUsuarioConversa(usuario) },
    include: { mensagens: { orderBy: { createdAt: "asc" } } },
  });

  if (!conversa) throw new Error("Conversa não encontrada.");

  return conversa;

}

async function obterOuCriarConversa(usuario, conversaId, primeiraMensagem) {

  if (conversaId) {

    const existente = await prisma.assistenteConversa.findFirst({
      where: { id: conversaId, ...escopoUsuarioConversa(usuario) },
    });

    if (!existente) throw new Error("Conversa não encontrada.");

    return existente;

  }

  return prisma.assistenteConversa.create({
    data: {
      usuarioId: usuario.id,
      titulo: gerarTitulo(primeiraMensagem),
    },
  });

}

// WhatsApp não tem como escolher/abrir uma conversa específica (não é
// uma tela com lista) -- cada usuário tem UMA thread contínua fixa,
// sempre a mesma, diferente da Web (onde cada "Nova conversa" cria
// outra). Primeira mensagem já cria.
async function obterConversaWhatsapp(usuario) {

  const existente = await prisma.assistenteConversa.findFirst({
    where: { ...escopoUsuarioConversa(usuario), canal: "WHATSAPP" },
  });

  if (existente) return existente;

  return prisma.assistenteConversa.create({
    data: {
      usuarioId: usuario.id,
      titulo: "WhatsApp",
      canal: "WHATSAPP",
    },
  });

}

async function mensagensDaConversa(conversaId) {

  const mensagens = await prisma.assistenteMensagem.findMany({
    where: { conversaId },
    orderBy: { createdAt: "desc" },
    take: LIMITE_HISTORICO_MENSAGENS,
  });

  return mensagens.reverse();

}

async function salvarMensagem(conversaId, role, conteudo) {

  await prisma.$transaction([
    prisma.assistenteMensagem.create({ data: { conversaId, role, conteudo } }),
    prisma.assistenteConversa.update({ where: { id: conversaId }, data: { updatedAt: new Date() } }),
  ]);

}

async function excluirConversa(usuario, id) {

  const resultado = await prisma.assistenteConversa.deleteMany({
    where: { id, usuarioId: usuario.id },
  });

  if (resultado.count === 0) throw new Error("Conversa não encontrada.");

}

module.exports = {
  listarConversas,
  buscarConversa,
  obterOuCriarConversa,
  obterConversaWhatsapp,
  mensagensDaConversa,
  salvarMensagem,
  excluirConversa,
};
