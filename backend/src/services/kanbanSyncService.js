const prisma = require("../config/prisma");

/*
  Sincronização automática de listas do Kanban (pedido do usuário em
  10/12/2026) -- uma lista com `fonteAutomatica` preenchida deixa de
  ser só manual: um cartão nasce/atualiza/arquiva sozinho pra cada
  registro real que bater com essa fonte, escopado pelo locadorId da
  PRÓPRIA LISTA (null = lista global, olha o sistema inteiro).

  Identidade do cartão automático = (fonteAutomatica, origemId) --
  ver @@unique([origemTipo, origemId]) em KanbanCartao no schema. Por
  isso só pode existir UMA lista por fonte com o mesmo locadorId: duas
  listas "Cobranças atrasadas" do mesmo locador tentando sincronizar o
  mesmo registro é erro de configuração, não bug -- deixa o erro subir
  (não trava o board inteiro por causa de UMA lista mal configurada,
  ver sincronizarTodas abaixo).
*/

function escopoLocadorReceita(locadorId) {
  if (!locadorId) return {};
  return {
    OR: [
      { locadorId },
      { contrato: { locadorId } },
      { inquilino: { kitnet: { unidade: { locadorId } } } },
    ],
  };
}

const FONTES = {

  RECEITAS_ATRASADAS: {

    rotulo: "Cobranças atrasadas",

    buscar: (locadorId) =>
      prisma.receita.findMany({
        where: { status: "ATRASADA", ...escopoLocadorReceita(locadorId) },
        include: {
          contrato: { include: { inquilino: true, kitnet: true, unidade: true } },
          inquilino: { include: { kitnet: { include: { unidade: true } } } },
        },
      }),

    titulo: (receita) => {
      const inquilino = receita.inquilino?.nome || receita.contrato?.inquilino?.nome || receita.pagadorNome || "Sem inquilino";
      const kitnet = receita.contrato?.kitnet || receita.inquilino?.kitnet;
      const unidade = receita.contrato?.unidade || receita.inquilino?.kitnet?.unidade;
      const local = [unidade?.nome, kitnet?.numero].filter(Boolean).join(" - ");
      const venc = receita.vencimento ? new Date(receita.vencimento).toLocaleDateString("pt-BR") : "sem data";
      return `${inquilino} -- R$ ${Number(receita.valor).toFixed(2)} (venceu em ${venc})${local ? ` -- ${local}` : ""}`;
    },

  },

  CONTRATOS_ENCERRADOS: {

    rotulo: "Contratos encerrados",

    buscar: (locadorId) =>
      prisma.contrato.findMany({
        where: { status: "ENCERRADO", ...(locadorId ? { locadorId } : {}) },
        include: { inquilino: true, kitnet: true, unidade: true },
      }),

    titulo: (contrato) => {
      const local = [contrato.unidade?.nome, contrato.kitnet?.numero].filter(Boolean).join(" - ");
      const fim = contrato.dataFim ? new Date(contrato.dataFim).toLocaleDateString("pt-BR") : null;
      return `${contrato.inquilino?.nome || "Sem inquilino"}${local ? ` -- ${local}` : ""}${fim ? ` (encerrado em ${fim})` : ""}`;
    },

  },

};

const sincronizarLista = async (lista) => {

  const fonte = FONTES[lista.fonteAutomatica];
  if (!fonte) return;

  const registros = await fonte.buscar(lista.locadorId);
  const idsAtuais = new Set(registros.map((r) => r.id));

  const existentes = await prisma.kanbanCartao.findMany({
    where: { listaId: lista.id, origemTipo: lista.fonteAutomatica },
  });
  const existentesPorOrigem = new Map(existentes.map((c) => [c.origemId, c]));

  let proximaPosicao = existentes.reduce((max, c) => Math.max(max, c.posicao), -1) + 1;

  for (const registro of registros) {

    const titulo = fonte.titulo(registro);
    const existente = existentesPorOrigem.get(registro.id);

    if (existente) {
      if (existente.titulo !== titulo || existente.arquivado) {
        await prisma.kanbanCartao.update({
          where: { id: existente.id },
          data: { titulo, arquivado: false },
        });
      }
      continue;
    }

    await prisma.kanbanCartao.create({
      data: {
        listaId: lista.id,
        titulo,
        posicao: proximaPosicao++,
        origemTipo: lista.fonteAutomatica,
        origemId: registro.id,
      },
    });

  }

  // Saiu da fonte (pagou, contrato reativado etc.) -- arquiva, não
  // exclui (preserva checklist/atividade se alguém usou o cartão).
  const paraArquivar = existentes.filter((c) => !c.arquivado && !idsAtuais.has(c.origemId));
  if (paraArquivar.length > 0) {
    await prisma.kanbanCartao.updateMany({
      where: { id: { in: paraArquivar.map((c) => c.id) } },
      data: { arquivado: true },
    });
  }

};

const sincronizarTodas = async () => {

  const listas = await prisma.kanbanLista.findMany({
    where: { arquivada: false, fonteAutomatica: { not: null } },
  });

  for (const lista of listas) {
    try {
      await sincronizarLista(lista);
    } catch (erro) {
      console.error(`[kanban] Falha ao sincronizar a lista "${lista.titulo}":`, erro.message);
    }
  }

};

module.exports = { sincronizarTodas, FONTES };
