const prisma = require("../config/prisma");
const logService = require("./logService");

// Catálogo simples (nome + ativo), igual Feriados -- usado por Despesa
// e Solicitacao pra classificar gasto por área. Puramente ilustrativo
// pra contabilidade (nunca integra com banco/gateway nenhum -- mesma
// regra de Despesa). Pedido do usuário em 18/12/2026.
const listar = () => {
  return prisma.centroCusto.findMany({
    orderBy: { nome: "asc" },
  });
};

const criar = async (dados, autor) => {

  if (!dados.nome || !dados.nome.trim()) {
    throw new Error("Nome é obrigatório.");
  }

  const centroCusto = await prisma.centroCusto.create({
    data: {
      nome: dados.nome.trim(),
      ativo: dados.ativo !== false,
    },
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "CENTROS_CUSTO",
    acao: "CRIAR",
    descricao: `Centro de custo "${centroCusto.nome}" cadastrado por ${autor?.nome || "Sistema"}.`,
  });

  return centroCusto;

};

const atualizar = async (id, dados, autor) => {

  const anterior = await prisma.centroCusto.findUnique({ where: { id } });

  if (!anterior) {
    throw new Error("Centro de custo não encontrado.");
  }

  if (dados.nome !== undefined && !dados.nome.trim()) {
    throw new Error("Nome é obrigatório.");
  }

  const centroCusto = await prisma.centroCusto.update({
    where: { id },
    data: {
      ...(dados.nome !== undefined && { nome: dados.nome.trim() }),
      ...(dados.ativo !== undefined && { ativo: dados.ativo }),
    },
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "CENTROS_CUSTO",
    acao: "ATUALIZAR",
    descricao: `Centro de custo "${anterior.nome}" atualizado por ${autor?.nome || "Sistema"}.`,
  });

  return centroCusto;

};

const remover = async (id, autor) => {

  const centroCusto = await prisma.centroCusto.findUnique({ where: { id } });

  if (!centroCusto) {
    throw new Error("Centro de custo não encontrado.");
  }

  const [emUsoDespesa, emUsoSolicitacao] = await Promise.all([
    prisma.despesa.count({ where: { centroCustoId: id } }),
    prisma.solicitacao.count({ where: { centroCustoId: id } }),
  ]);

  if (emUsoDespesa > 0 || emUsoSolicitacao > 0) {
    throw new Error(
      `Não é possível excluir: ainda está em uso em ${emUsoDespesa} despesa(s) e ${emUsoSolicitacao} solicitação(ões). Desative em vez de excluir.`
    );
  }

  await prisma.centroCusto.delete({ where: { id } });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "CENTROS_CUSTO",
    acao: "EXCLUIR",
    descricao: `Centro de custo "${centroCusto.nome}" excluído por ${autor?.nome || "Sistema"}.`,
  });

  return centroCusto;

};

module.exports = {
  listar,
  criar,
  atualizar,
  remover,
};
