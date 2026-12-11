const prisma = require("../config/prisma");
const kanbanSyncService = require("./kanbanSyncService");

/*
  Kanban (pedido do usuário em 04/12/2026) -- quadro livre estilo
  Trello, reconstrução do BY. Um quadro só por enquanto: lista/cartão
  sempre pertencem a ESSE quadro implícito, sem tabela de "quadros".

  Reordenar (lista ou cartão) sempre manda o array COMPLETO de ids na
  ordem final de onde ficou -- mais simples e sem risco de conflito de
  posição fracionária que outra abordagem teria.
*/

const INCLUDE_CARTAO = {
  etiquetas: { include: { etiqueta: true } },
  checklists: { include: { itens: { orderBy: { posicao: "asc" } } }, orderBy: { posicao: "asc" } },
};

function formatarCartao(cartao) {
  return {
    ...cartao,
    etiquetas: cartao.etiquetas.map((e) => e.etiqueta),
  };
}

// Trava direto no service (não só esconder na listagem): sem isso, um
// usuário restrito a um locador poderia ler/editar/mover um cartão de
// outro locador só adivinhando o id na chamada direta da API.
async function garantirAcessoLista(id, usuario) {
  if (!usuario?.locadorId) return;
  const lista = await prisma.kanbanLista.findUnique({ where: { id }, select: { locadorId: true } });
  if (lista && lista.locadorId && lista.locadorId !== usuario.locadorId) {
    throw new Error("Lista não encontrada.");
  }
}

async function garantirAcessoCartao(id, usuario) {
  if (!usuario?.locadorId) return;
  const cartao = await prisma.kanbanCartao.findUnique({ where: { id }, select: { lista: { select: { locadorId: true } } } });
  if (cartao && cartao.lista.locadorId && cartao.lista.locadorId !== usuario.locadorId) {
    throw new Error("Cartão não encontrado.");
  }
}

// Pedido do usuário em 10/12/2026: cada conta (locador) só vê o que é
// dela -- mesmo critério de Usuario.locadorId (sem locador = vê o
// quadro inteiro). Sincroniza as listas automáticas ANTES de listar,
// pra ficar sempre "ao vivo" sem precisar de job/cron à parte.
const listarQuadro = async (usuario) => {

  await kanbanSyncService.sincronizarTodas().catch((erro) =>
    console.error("[kanban] Sincronização automática falhou:", erro.message)
  );

  const listas = await prisma.kanbanLista.findMany({
    where: {
      arquivada: false,
      ...(usuario?.locadorId
        ? { OR: [{ locadorId: usuario.locadorId }, { locadorId: null }] }
        : {}),
    },
    orderBy: { posicao: "asc" },
    include: {
      cartoes: {
        where: { arquivado: false },
        orderBy: { posicao: "asc" },
        include: INCLUDE_CARTAO,
      },
    },
  });

  return listas.map((lista) => ({
    ...lista,
    cartoes: lista.cartoes.map(formatarCartao),
  }));

};

// ===== Listas =====

const criarLista = async ({ titulo, cor }, usuario) => {

  const ultima = await prisma.kanbanLista.findFirst({
    where: { arquivada: false },
    orderBy: { posicao: "desc" },
  });

  return prisma.kanbanLista.create({
    data: {
      titulo,
      cor: cor || null,
      posicao: (ultima?.posicao ?? -1) + 1,
      locadorId: usuario?.locadorId || null,
    },
  });

};

const atualizarLista = async (id, { titulo, cor, fixada, fonteAutomatica }, usuario) => {

  await garantirAcessoLista(id, usuario);

  const dados = {};
  if (titulo !== undefined) dados.titulo = titulo;
  if (cor !== undefined) dados.cor = cor;
  if (fixada !== undefined) dados.fixada = fixada;
  if (fonteAutomatica !== undefined) dados.fonteAutomatica = fonteAutomatica || null;

  return prisma.kanbanLista.update({ where: { id }, data: dados });

};

const reordenarListas = async (ids) => {

  await prisma.$transaction(
    ids.map((id, posicao) => prisma.kanbanLista.update({ where: { id }, data: { posicao } }))
  );

};

const arquivarLista = async (id, usuario) => {
  await garantirAcessoLista(id, usuario);
  return prisma.kanbanLista.update({ where: { id }, data: { arquivada: true } });
};

const copiarLista = async (id, usuario) => {

  await garantirAcessoLista(id, usuario);

  const original = await prisma.kanbanLista.findUnique({
    where: { id },
    include: { cartoes: { where: { arquivado: false }, orderBy: { posicao: "asc" } } },
  });

  if (!original) throw new Error("Lista não encontrada.");

  const ultima = await prisma.kanbanLista.findFirst({
    where: { arquivada: false },
    orderBy: { posicao: "desc" },
  });

  const nova = await prisma.kanbanLista.create({
    data: {
      titulo: `${original.titulo} (cópia)`,
      cor: original.cor,
      posicao: (ultima?.posicao ?? -1) + 1,
      locadorId: original.locadorId,
      // fonteAutomatica NUNCA copia -- duas listas sincronizando a
      // mesma fonte pro mesmo locador bateria na constraint única de
      // (origemTipo, origemId) de KanbanCartao.
    },
  });

  for (const cartao of original.cartoes) {
    await prisma.kanbanCartao.create({
      data: {
        listaId: nova.id,
        titulo: cartao.titulo,
        descricao: cartao.descricao,
        posicao: cartao.posicao,
      },
    });
  }

  return nova;

};

// ===== Cartões =====

const criarCartao = async (listaId, { titulo }, autor) => {

  await garantirAcessoLista(listaId, autor);

  const ultimo = await prisma.kanbanCartao.findFirst({
    where: { listaId, arquivado: false },
    orderBy: { posicao: "desc" },
  });

  const cartao = await prisma.kanbanCartao.create({
    data: {
      listaId,
      titulo,
      posicao: (ultimo?.posicao ?? -1) + 1,
      criadoPorNome: autor?.nome || null,
    },
  });

  await prisma.kanbanAtividade.create({
    data: { cartaoId: cartao.id, texto: `${autor?.nome || "Alguém"} criou este cartão.`, autorNome: autor?.nome },
  });

  return cartao;

};

const obterCartao = async (id, usuario) => {

  await garantirAcessoCartao(id, usuario);

  const cartao = await prisma.kanbanCartao.findUnique({
    where: { id },
    include: {
      ...INCLUDE_CARTAO,
      atividades: { orderBy: { createdAt: "desc" } },
    },
  });

  if (!cartao) return null;

  return formatarCartao(cartao);

};

const CAMPOS_LEGIVEIS = {
  titulo: "título",
  descricao: "descrição",
  dataInicio: "data de início",
  dataEntrega: "data de entrega",
};

const atualizarCartao = async (id, dados, autor) => {

  await garantirAcessoCartao(id, autor);

  const atual = await prisma.kanbanCartao.findUnique({ where: { id } });
  if (!atual) throw new Error("Cartão não encontrado.");

  const permitido = ["titulo", "descricao", "concluido", "dataInicio", "dataEntrega"];
  const data = {};

  for (const campo of permitido) {
    if (dados[campo] === undefined) continue;
    data[campo] = campo === "dataInicio" || campo === "dataEntrega"
      ? (dados[campo] ? new Date(dados[campo]) : null)
      : dados[campo];
  }

  const cartao = await prisma.kanbanCartao.update({ where: { id }, data });

  if (dados.concluido !== undefined && dados.concluido !== atual.concluido) {
    await prisma.kanbanAtividade.create({
      data: {
        cartaoId: id,
        texto: `${autor?.nome || "Alguém"} marcou este cartão como ${dados.concluido ? "concluído" : "não concluído"}.`,
        autorNome: autor?.nome,
      },
    });
  } else {
    const alterados = Object.keys(data).filter((c) => c !== "concluido");
    if (alterados.length > 0) {
      const lista = alterados.map((c) => CAMPOS_LEGIVEIS[c] || c).join(", ");
      await prisma.kanbanAtividade.create({
        data: { cartaoId: id, texto: `${autor?.nome || "Alguém"} editou ${lista}.`, autorNome: autor?.nome },
      });
    }
  }

  return cartao;

};

const moverCartao = async (id, { listaId, ids }, autor) => {

  await garantirAcessoCartao(id, autor);
  await garantirAcessoLista(listaId, autor);

  const atual = await prisma.kanbanCartao.findUnique({ where: { id }, include: { lista: true } });
  if (!atual) throw new Error("Cartão não encontrado.");

  const mudouDeLista = atual.listaId !== listaId;

  await prisma.$transaction([
    prisma.kanbanCartao.update({ where: { id }, data: { listaId } }),
    ...ids.map((cartaoId, posicao) => prisma.kanbanCartao.update({ where: { id: cartaoId }, data: { posicao } })),
  ]);

  if (mudouDeLista) {
    const novaLista = await prisma.kanbanLista.findUnique({ where: { id: listaId } });
    await prisma.kanbanAtividade.create({
      data: {
        cartaoId: id,
        texto: `${autor?.nome || "Alguém"} moveu este cartão de "${atual.lista.titulo}" para "${novaLista?.titulo || ""}".`,
        autorNome: autor?.nome,
      },
    });
  }

};

const arquivarCartao = async (id, usuario) => {
  await garantirAcessoCartao(id, usuario);
  return prisma.kanbanCartao.update({ where: { id }, data: { arquivado: true } });
};

// ===== Etiquetas =====

const listarEtiquetas = async () => {
  return prisma.kanbanEtiqueta.findMany({ orderBy: { createdAt: "asc" } });
};

const criarEtiqueta = async ({ nome, cor }) => {
  return prisma.kanbanEtiqueta.create({ data: { nome, cor } });
};

const atualizarEtiqueta = async (id, { nome, cor }) => {

  const dados = {};
  if (nome !== undefined) dados.nome = nome;
  if (cor !== undefined) dados.cor = cor;

  return prisma.kanbanEtiqueta.update({ where: { id }, data: dados });

};

const excluirEtiqueta = async (id) => {
  return prisma.kanbanEtiqueta.delete({ where: { id } });
};

const alternarEtiquetaCartao = async (cartaoId, etiquetaId) => {

  const existente = await prisma.kanbanCartaoEtiqueta.findUnique({
    where: { cartaoId_etiquetaId: { cartaoId, etiquetaId } },
  });

  if (existente) {
    await prisma.kanbanCartaoEtiqueta.delete({ where: { cartaoId_etiquetaId: { cartaoId, etiquetaId } } });
  } else {
    await prisma.kanbanCartaoEtiqueta.create({ data: { cartaoId, etiquetaId } });
  }

};

// ===== Checklist =====

const criarChecklist = async (cartaoId, { titulo }) => {

  const ultimo = await prisma.kanbanChecklist.findFirst({ where: { cartaoId }, orderBy: { posicao: "desc" } });

  return prisma.kanbanChecklist.create({
    data: { cartaoId, titulo: titulo || "Checklist", posicao: (ultimo?.posicao ?? -1) + 1 },
    include: { itens: true },
  });

};

const excluirChecklist = async (id) => {
  return prisma.kanbanChecklist.delete({ where: { id } });
};

const criarItemChecklist = async (checklistId, { texto }) => {

  const ultimo = await prisma.kanbanChecklistItem.findFirst({ where: { checklistId }, orderBy: { posicao: "desc" } });

  return prisma.kanbanChecklistItem.create({
    data: { checklistId, texto, posicao: (ultimo?.posicao ?? -1) + 1 },
  });

};

const atualizarItemChecklist = async (id, { texto, concluido }) => {

  const dados = {};
  if (texto !== undefined) dados.texto = texto;
  if (concluido !== undefined) dados.concluido = concluido;

  return prisma.kanbanChecklistItem.update({ where: { id }, data: dados });

};

const excluirItemChecklist = async (id) => {
  return prisma.kanbanChecklistItem.delete({ where: { id } });
};

module.exports = {
  listarQuadro,
  criarLista,
  atualizarLista,
  reordenarListas,
  arquivarLista,
  copiarLista,
  criarCartao,
  obterCartao,
  atualizarCartao,
  moverCartao,
  arquivarCartao,
  listarEtiquetas,
  criarEtiqueta,
  atualizarEtiqueta,
  excluirEtiqueta,
  alternarEtiquetaCartao,
  criarChecklist,
  excluirChecklist,
  criarItemChecklist,
  atualizarItemChecklist,
  excluirItemChecklist,
};
