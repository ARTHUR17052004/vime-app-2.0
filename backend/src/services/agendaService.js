const prisma = require("../config/prisma");
const { filtroReceita, filtroContrato, filtroVistoria } = require("../utils/escopoLocador");
const diaUtil = require("../utils/diaUtil");

/*
  Agenda (pedido do usuário em 04/12/2026): calendário pra gerência e
  operação se atentarem às datas. Eventos automáticos NUNCA são
  gravados aqui -- são montados na hora, lendo o que já existe no
  resto do sistema (mesmas fontes que o BI Insights usa), pra nunca
  divergir do que Contratos/Financeiro/Vistorias já mostram. Só a
  anotação livre (AgendaNota) é dado próprio da Agenda.
*/

// Mesmo fix de timezone já aplicado em insightsService.js --
// "AAAA-MM-DD" vindo da query precisa virar meia-noite LOCAL, não UTC.
function dataLocalDoISO(valor) {
  if (typeof valor === "string" && /^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    const [ano, mes, dia] = valor.split("-").map(Number);
    return new Date(ano, mes - 1, dia);
  }
  return new Date(valor);
}

function dataISO(data) {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  const dia = String(data.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

function periodoDaQuery({ inicio, fim }) {
  const dataInicio = inicio ? dataLocalDoISO(inicio) : new Date();
  const dataFim = fim ? dataLocalDoISO(fim) : dataInicio;

  dataInicio.setHours(0, 0, 0, 0);
  dataFim.setHours(23, 59, 59, 999);

  return { dataInicio, dataFim };
}

// Agrupa tudo num mapa "AAAA-MM-DD" -> [eventos], cada evento com tipo
// (pra cor/ícone no calendário) e navegação (pra abrir o registro de
// origem a partir do dia).
const eventosDoPeriodo = async (usuario, query) => {

  const { dataInicio, dataFim } = periodoDaQuery(query);

  // Feriado nunca é por locador nem precisa de permissão extra -- mesma
  // definição de sempre (Administração > Feriados): nacionais
  // calculados (diaUtil) + adicionais cadastrados (tabela Feriado).
  const feriadosAdicionais = await prisma.feriado.findMany({
    where: { data: { gte: dataInicio, lte: dataFim } },
  });

  const feriadosDoPeriodo = [
    ...diaUtil.feriadosNacionais(dataInicio.getFullYear()),
    ...feriadosAdicionais,
  ].filter((f) => f.data >= dataInicio && f.data <= dataFim);

  const [contratosVencendo, cobrancas, progressos, vistoriasAvulsas] = await Promise.all([

    prisma.contrato.findMany({
      where: {
        ...filtroContrato(usuario),
        status: "ATIVO",
        dataFim: { gte: dataInicio, lte: dataFim },
      },
      select: {
        id: true,
        dataFim: true,
        inquilino: { select: { nome: true } },
        kitnet: { select: { nome: true, numero: true } },
        unidade: { select: { nome: true } },
      },
    }),

    prisma.receita.findMany({
      where: {
        ...filtroReceita(usuario),
        status: { in: ["PENDENTE", "ATRASADA"] },
        vencimento: { gte: dataInicio, lte: dataFim },
      },
      select: {
        id: true,
        descricao: true,
        valor: true,
        status: true,
        vencimento: true,
      },
    }),

    prisma.vistoriaProgresso.findMany({
      where: {
        dataProxima: { gte: dataInicio, lte: dataFim },
        vistoria: filtroVistoria(usuario),
      },
      select: {
        id: true,
        dataProxima: true,
        vistoria: { select: { id: true, titulo: true } },
        unidade: { select: { nome: true } },
      },
    }),

    // Vistorias "Geral" (sem progresso por residência ainda iniciado) --
    // usam a própria data/dataProxima como próximo prazo.
    prisma.vistoria.findMany({
      where: {
        ...filtroVistoria(usuario),
        progressos: { none: {} },
        OR: [
          { dataProxima: { gte: dataInicio, lte: dataFim } },
          { data: { gte: dataInicio, lte: dataFim } },
        ],
      },
      select: {
        id: true,
        titulo: true,
        data: true,
        dataProxima: true,
        unidade: { select: { nome: true } },
      },
    }),

  ]);

  const mapa = {};

  function adicionar(data, evento) {
    const chave = dataISO(new Date(data));
    if (!mapa[chave]) mapa[chave] = [];
    mapa[chave].push(evento);
  }

  for (const f of feriadosDoPeriodo) {
    adicionar(f.data, {
      tipo: "feriado",
      titulo: f.nome,
      subtitulo: "Feriado",
      navegacao: { href: "/administracao/feriados", query: {} },
    });
  }

  for (const c of contratosVencendo) {
    const kitnetNome = c.kitnet?.nome || c.kitnet?.numero;
    adicionar(c.dataFim, {
      tipo: "contrato_vencendo",
      titulo: `Contrato vence -- ${c.inquilino?.nome || "Inquilino"}`,
      subtitulo: [c.unidade?.nome, kitnetNome ? `Kitnet ${kitnetNome}` : null].filter(Boolean).join(" · "),
      navegacao: { href: "/contratos", query: {} },
    });
  }

  for (const r of cobrancas) {
    adicionar(r.vencimento, {
      tipo: r.status === "ATRASADA" ? "cobranca_atrasada" : "cobranca_a_vencer",
      titulo: r.descricao || "Cobrança",
      subtitulo: `R$ ${Number(r.valor || 0).toFixed(2)}`,
      navegacao: { href: "/financeiro", query: {} },
    });
  }

  for (const p of progressos) {
    adicionar(p.dataProxima, {
      tipo: "vistoria",
      titulo: `Vistoria -- ${p.vistoria?.titulo || ""}`,
      subtitulo: p.unidade?.nome || "",
      navegacao: { href: "/vistorias", query: {} },
    });
  }

  for (const v of vistoriasAvulsas) {
    const data = v.dataProxima || v.data;
    if (!data) continue;
    adicionar(data, {
      tipo: "vistoria",
      titulo: `Vistoria -- ${v.titulo}`,
      subtitulo: v.unidade?.nome || "Geral",
      navegacao: { href: "/vistorias", query: {} },
    });
  }

  return mapa;

};

const listarNotas = async (query, usuario) => {

  const { dataInicio, dataFim } = periodoDaQuery(query);

  // Anotação é pessoal -- pedido do usuário em 04/12/2026: "a minha
  // agenda é diferente da do Hebert, do Helder, da Mariana etc". Os
  // eventos automáticos continuam iguais pra quem tem acesso ao mesmo
  // escopo (já respeitam locador); só a anotação livre é por usuário.
  const notas = await prisma.agendaNota.findMany({
    where: { data: { gte: dataInicio, lte: dataFim }, autorId: usuario.id },
    orderBy: { createdAt: "asc" },
  });

  // Manda "AAAA-MM-DD" pronto em vez do DateTime cru -- um timestamp
  // some-e-volta pelo fuso do NAVEGADOR (que pode não bater com o do
  // servidor) e troca o dia errado (bug relatado em 04/12/2026: nota
  // do dia 4 ficava presa no dia 3). String pura não tem esse problema.
  return notas.map((n) => ({ ...n, data: dataISO(new Date(n.data)) }));

};

const criarNota = async ({ data, texto }, autor) => {

  return prisma.agendaNota.create({
    data: {
      data: dataLocalDoISO(data),
      texto,
      autorId: autor?.id || null,
      autorNome: autor?.nome || null,
    },
  });

};

async function garantirDona(id, usuario) {

  const nota = await prisma.agendaNota.findUnique({ where: { id } });

  if (!nota || nota.autorId !== usuario.id) {
    throw new Error("Anotação não encontrada.");
  }

}

const atualizarNota = async (id, { texto }, usuario) => {

  await garantirDona(id, usuario);

  return prisma.agendaNota.update({
    where: { id },
    data: { texto },
  });

};

const excluirNota = async (id, usuario) => {

  await garantirDona(id, usuario);

  return prisma.agendaNota.delete({ where: { id } });

};

module.exports = {
  eventosDoPeriodo,
  listarNotas,
  criarNota,
  atualizarNota,
  excluirNota,
};
