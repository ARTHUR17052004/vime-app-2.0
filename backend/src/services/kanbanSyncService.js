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

const MS_DIA = 24 * 60 * 60 * 1000;
const diasAtrasoDe = (vencimento, agora = new Date()) =>
  Math.floor((agora.getTime() - new Date(vencimento).getTime()) / MS_DIA);

// Pedido do usuário em 10/12/2026: um cartão por CONTRATO ATIVO (um
// inquilino/kitnet em uso), classificado pela pior cobrança ATRASADA
// dele (a de vencimento mais antigo) -- sem nenhuma, "em dia". Como
// cada bucket tem critério mutuamente exclusivo, um contrato aparece
// em exatamente 1 das 5 listas a cada sincronização; quando o atraso
// aumenta (ou ele paga), sincronizarLista arquiva sozinho o cartão da
// lista errada (não bateu mais na busca) e cria na lista certa -- sem
// precisar de nenhuma lógica cruzada entre listas.
async function contratosAtivosComBucket(locadorId) {

  const contratos = await prisma.contrato.findMany({
    where: { status: "ATIVO", ...(locadorId ? { locadorId } : {}) },
    // arquivoDados é o PDF/foto do contrato em base64 -- pode ter vários
    // MB e sem isso o findMany praticamente trava (mesmo problema já
    // documentado em contratoService.listar).
    omit: { arquivoDados: true },
    include: {
      inquilino: true,
      kitnet: true,
      unidade: true,
    },
  });

  const contratoPorId = new Map(contratos.map((c) => [c.id, c]));
  const contratoPorInquilinoId = new Map(contratos.map((c) => [c.inquilinoId, c]));

  // A cobrança do aluguel normalmente só é criada com inquilinoId (ver
  // gatewayPagamentoService.resolverPagador) -- contratoId fica vazio na
  // maioria das receitas. Usar só `contrato.receitas` (relação por
  // contratoId) deixava quase todo mundo "em dia" mesmo com atraso de
  // verdade no Financeiro (bug relatado pelo usuário em 10/12/2026) --
  // por isso busca também por inquilinoId, não só pela relação direta.
  const receitasAtrasadas = await prisma.receita.findMany({
    where: {
      status: "ATRASADA",
      OR: [
        { contratoId: { in: [...contratoPorId.keys()] } },
        { inquilinoId: { in: [...contratoPorInquilinoId.keys()] } },
      ],
    },
    orderBy: { vencimento: "asc" },
  });

  const maisAntigaPorContrato = new Map();

  for (const receita of receitasAtrasadas) {

    const contrato = (receita.contratoId && contratoPorId.get(receita.contratoId))
      || (receita.inquilinoId && contratoPorInquilinoId.get(receita.inquilinoId));

    if (!contrato) continue;

    const atual = maisAntigaPorContrato.get(contrato.id);
    if (!atual || new Date(receita.vencimento) < new Date(atual.vencimento)) {
      maisAntigaPorContrato.set(contrato.id, receita);
    }

  }

  return contratos.map((contrato) => {
    const maisAntiga = maisAntigaPorContrato.get(contrato.id);
    const diasAtraso = maisAntiga?.vencimento ? Math.max(0, diasAtrasoDe(maisAntiga.vencimento)) : 0;
    let bucket;
    if (!maisAntiga) bucket = "CONTRATOS_EM_DIA";
    else if (diasAtraso >= 7) bucket = "CONTRATOS_ATRASADO_7D";
    else if (diasAtraso >= 5) bucket = "CONTRATOS_ATRASADO_5D";
    else if (diasAtraso >= 3) bucket = "CONTRATOS_ATRASADO_3D";
    else bucket = "CONTRATOS_ATRASADO";
    // Categoria (Aluguel/Taxa/Multa/Excedente/Outros) da MESMA cobrança
    // que decidiu o bucket -- usada abaixo pra etiquetar o cartão com o
    // tipo de cobrança, não só o status de atraso.
    return { ...contrato, diasAtraso, bucket, categoriaAtraso: maisAntiga?.categoria || null };
  });

}

function tituloContrato(item) {
  const nome = item.inquilino?.nome || "Sem inquilino";
  const local = [item.unidade?.nome, item.kitnet?.numero].filter(Boolean).join(" - ");
  const sufixo = item.diasAtraso > 0 ? ` -- ${item.diasAtraso} dia(s) de atraso` : " -- em dia";
  return `${nome}${local ? ` -- ${local}` : ""}${sufixo}`;
}

function fonteBucket(bucket) {
  return {
    buscar: async (locadorId) => {
      const itens = await contratosAtivosComBucket(locadorId);
      return itens.filter((item) => item.bucket === bucket);
    },
    titulo: tituloContrato,
    etiquetaPorRegistro: (item) => item.categoriaAtraso,
  };
}

// Pedido do usuário em 10/12/2026: além de estar na lista certa, cada
// cartão automático de contrato leva uma etiqueta colorida (mesma cor
// da lista) -- assim o status continua visível mesmo fora de contexto
// (cartão fixado, busca, etc.), sem depender só de em qual lista ele
// está. Cor igual à CORES_LISTA usada no frontend pra essas 5 listas
// (ver ColunaLista.jsx).
const FONTES = {

  CONTRATOS_EM_DIA: { rotulo: "Inquilinos em dia", etiqueta: { nome: "Em dia", cor: "#2f9e44" }, ...fonteBucket("CONTRATOS_EM_DIA") },
  CONTRATOS_ATRASADO: { rotulo: "Inquilinos atrasados", etiqueta: { nome: "Atrasado", cor: "#e8a100" }, ...fonteBucket("CONTRATOS_ATRASADO") },
  CONTRATOS_ATRASADO_3D: { rotulo: "Atrasados há 3+ dias", etiqueta: { nome: "Atrasado há 3 dias", cor: "#e8590c" }, ...fonteBucket("CONTRATOS_ATRASADO_3D") },
  CONTRATOS_ATRASADO_5D: { rotulo: "Atrasados há 5+ dias", etiqueta: { nome: "Atrasado há 5 dias", cor: "#e03131" }, ...fonteBucket("CONTRATOS_ATRASADO_5D") },
  CONTRATOS_ATRASADO_7D: { rotulo: "Atrasados há 7 dias ou mais", etiqueta: { nome: "Atrasado há 7 dias ou mais", cor: "#9c36b5" }, ...fonteBucket("CONTRATOS_ATRASADO_7D") },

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

    etiquetaPorRegistro: (receita) => receita.categoria,

  },

  CONTRATOS_ENCERRADOS: {

    rotulo: "Contratos encerrados",

    etiqueta: { nome: "Encerrado", cor: "#868e96" },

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

// find-or-create -- etiqueta é identificada só pelo nome (sem campo
// único no schema pra isso, então confere na mão). Cacheada em memória
// por rodada de sincronização (chamada de novo a cada sincronizarTodas,
// não entre uma chamada e outra) só pra não repetir a query em cada
// cartão da mesma lista.
const cacheEtiquetas = new Map();

async function obterOuCriarEtiqueta({ nome, cor }) {

  if (cacheEtiquetas.has(nome)) return cacheEtiquetas.get(nome);

  let etiqueta = await prisma.kanbanEtiqueta.findFirst({ where: { nome } });

  if (!etiqueta) {
    etiqueta = await prisma.kanbanEtiqueta.create({ data: { nome, cor } });
  }

  cacheEtiquetas.set(nome, etiqueta);

  return etiqueta;

}

// Tipo de cobrança (Aluguel/Taxa/Multa/Excedente/Outros, mesmas opções
// do <select> de Receita.categoria -- pedido do usuário em 16/12/2026)
// SÓ busca etiqueta já existente, nunca cria: essas etiquetas são
// mantidas na mão pelo usuário (nome e cor escolhidos por ele), aqui só
// automatiza o vínculo. Sem etiqueta com esse nome ainda -- ignora
// silenciosamente, não é erro de sincronização.
const cacheEtiquetasPorNome = new Map();

async function obterEtiquetaExistente(nome) {

  if (!nome) return null;

  const chave = nome.trim().toLowerCase();
  if (cacheEtiquetasPorNome.has(chave)) return cacheEtiquetasPorNome.get(chave);

  const etiqueta = await prisma.kanbanEtiqueta.findFirst({
    where: { nome: { equals: chave, mode: "insensitive" } },
  });

  cacheEtiquetasPorNome.set(chave, etiqueta || null);

  return etiqueta || null;

}

// Nomes que Receita.categoria pode assumir (ver <select> em
// ReceitaForm.jsx) -- usado só pra saber quais etiquetas de um cartão
// são "de categoria" (geridas por aqui) e podem ser trocadas quando a
// cobrança mais antiga em atraso de um contrato muda, sem mexer em
// etiquetas que o usuário tenha colocado na mão por outro motivo.
const CATEGORIAS_RECEITA = ["Aluguel", "Multa", "Taxa", "Excedente", "Outros"];

const sincronizarLista = async (lista) => {

  const fonte = FONTES[lista.fonteAutomatica];
  if (!fonte) return;

  const etiqueta = fonte.etiqueta ? await obterOuCriarEtiqueta(fonte.etiqueta) : null;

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

    let cartaoId = existente?.id;

    if (existente) {
      if (existente.titulo !== titulo || existente.arquivado) {
        await prisma.kanbanCartao.update({
          where: { id: existente.id },
          data: { titulo, arquivado: false },
        });
      }
    } else {

      const criado = await prisma.kanbanCartao.create({
        data: {
          listaId: lista.id,
          titulo,
          posicao: proximaPosicao++,
          origemTipo: lista.fonteAutomatica,
          origemId: registro.id,
        },
      });

      cartaoId = criado.id;

    }

    // Backfill pros cartões que já existiam antes da etiqueta ter sido
    // criada (pedido do usuário em 10/12/2026), não só os novos daqui
    // pra frente -- ignora se já tiver (não duplica, não mexe em
    // etiqueta que o usuário tenha tirado na mão).
    if (etiqueta && cartaoId) {

      const jaTemEtiqueta = await prisma.kanbanCartaoEtiqueta.findUnique({
        where: { cartaoId_etiquetaId: { cartaoId, etiquetaId: etiqueta.id } },
      });

      if (!jaTemEtiqueta) {
        await prisma.kanbanCartaoEtiqueta.create({
          data: { cartaoId, etiquetaId: etiqueta.id },
        });
      }

    }

    // Etiqueta de tipo de cobrança (Aluguel/Taxa/Multa/...) -- pedido
    // do usuário em 16/12/2026. Troca sozinha se a cobrança mais antiga
    // em atraso mudar de categoria entre uma sincronização e outra (ex:
    // a de Aluguel foi paga e agora a mais antiga em aberto é uma
    // Taxa) -- por isso remove qualquer etiqueta de categoria antiga
    // antes de garantir a atual, em vez de só adicionar.
    if (fonte.etiquetaPorRegistro && cartaoId) {

      const etiquetaAlvo = await obterEtiquetaExistente(fonte.etiquetaPorRegistro(registro));

      const vinculosDeCategoria = await prisma.kanbanCartaoEtiqueta.findMany({
        where: { cartaoId, etiqueta: { nome: { in: CATEGORIAS_RECEITA, mode: "insensitive" } } },
      });

      for (const vinculo of vinculosDeCategoria) {
        if (!etiquetaAlvo || vinculo.etiquetaId !== etiquetaAlvo.id) {
          await prisma.kanbanCartaoEtiqueta.delete({
            where: { cartaoId_etiquetaId: { cartaoId, etiquetaId: vinculo.etiquetaId } },
          });
        }
      }

      if (etiquetaAlvo && !vinculosDeCategoria.some((v) => v.etiquetaId === etiquetaAlvo.id)) {
        await prisma.kanbanCartaoEtiqueta.create({
          data: { cartaoId, etiquetaId: etiquetaAlvo.id },
        });
      }

    }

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
