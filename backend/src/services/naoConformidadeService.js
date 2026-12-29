const prisma = require('../config/prisma');
const diaUtil = require('../utils/diaUtil');

/*
  Painel de Não Conformidades (Relatórios > Não Conformidades) --
  pedido do usuário em 28/12/2026. Reúne pendências operacionais que
  precisam de ação humana (kitnet vazia, cobrança sem tratativa,
  solicitação parada, vistoria atrasada, contrato sem decisão...),
  separadas por locador.

  Duas regras vieram explícitas do usuário:
  1) Só mostra categoria com pelo menos 1 ocorrência -- por isso cada
     função abaixo devolve um array, e `gerar()` descarta a categoria
     inteira se vier vazio.
  2) Zero divergência com o sistema -- por isso roda tudo AO VIVO
     (sem cache/tabela própria) e cada critério abaixo é o MESMO já
     usado pelos jobs automáticos citados nos comentários, nunca um
     número reinventado. Onde não existia job nenhum (ex.: aprovação
     de Solicitação parada), o limiar é novo e está marcado como tal --
     confirmado com o usuário antes de implementar.
*/

const MS_DIA = 24 * 60 * 60 * 1000;

function diasAte(data) {
  return Math.floor((Date.now() - new Date(data).getTime()) / MS_DIA);
}

function local(unidadeNome, kitnetNumero) {
  if (!unidadeNome) return '(sem residência vinculada)';
  return kitnetNumero ? `${unidadeNome} / Kitnet ${kitnetNumero}` : unidadeNome;
}

// === Financeiro ======================================================

// Mesmo critério de verificarAtrasoCorteJob.js pra saber quem JÁ
// DEVERIA ter escalada de corte e não tem -- categoria Aluguel,
// cobrança realmente enviada ao banco, contrato ainda não encerrado,
// vencida há 3 dias ÚTEIS (com feriados de verdade, não corridos).
async function receitasAtivasSemTratativa() {

  const agora = new Date();
  const limiteSolto = new Date(agora);
  limiteSolto.setHours(limiteSolto.getHours() - 72);

  const candidatas = await prisma.receita.findMany({
    where: {
      status: 'ATRASADA',
      categoria: 'Aluguel',
      vencimento: { lte: limiteSolto },
      vistoriaCorteAtrasoCriadaEm: null,
      gatewayReferencia: { not: null },
      OR: [
        { contratoId: null },
        { contrato: { status: { not: 'ENCERRADO' } } },
      ],
    },
    include: {
      contrato: { include: { inquilino: true, kitnet: { include: { unidade: true } } } },
      inquilino: { include: { kitnet: { include: { unidade: true } } } },
    },
  });

  if (candidatas.length === 0) return [];

  const feriadosSet = await diaUtil.obterFeriadosSet([agora.getFullYear(), agora.getFullYear() + 1]);

  return candidatas
    .filter((r) => diaUtil.adicionarDiasUteis(new Date(r.vencimento), 3, feriadosSet) <= agora)
    .map((r) => {
      const inquilino = r.inquilino || r.contrato?.inquilino;
      const kitnet = r.contrato?.kitnet || r.inquilino?.kitnet;
      return {
        titulo: inquilino?.nome || r.pagadorNome || '(sem inquilino vinculado)',
        detalhe: `${local(kitnet?.unidade?.nome, kitnet?.numero)} — vencida há ${diasAte(r.vencimento)} dias — R$ ${Number(r.valor).toFixed(2)}`,
        locadorId: kitnet?.unidade?.locadorId || r.contrato?.locadorId || null,
      };
    });

}

// Receita ATRASADA de contrato já ENCERRADO (ex-inquilino, multa de
// quebra contratual etc.) -- essa nunca entra na escalada de corte
// (não faz sentido cortar água de quem já saiu, ver
// verificarAtrasoCorteJob.js), então toda ocorrência aqui já é por
// definição "sem nenhuma tratativa" -- candidata a negativação manual.
async function receitasExInquilinoSemTratativa() {

  const receitas = await prisma.receita.findMany({
    where: {
      status: 'ATRASADA',
      contrato: { status: 'ENCERRADO' },
    },
    include: {
      contrato: { include: { inquilino: true, kitnet: { include: { unidade: true } } } },
    },
  });

  return receitas.map((r) => {
    const kitnet = r.contrato?.kitnet;
    return {
      titulo: r.contrato?.inquilino?.nome || '(ex-inquilino)',
      detalhe: `${local(kitnet?.unidade?.nome, kitnet?.numero)} — vencida há ${diasAte(r.vencimento)} dias — R$ ${Number(r.valor).toFixed(2)} — ${r.descricao}`,
      locadorId: kitnet?.unidade?.locadorId || r.contrato?.locadorId || null,
    };
  });

}

// Mesmo critério de verificarCobrancaNaoEnviadaJob.js.
async function cobrancasNuncaEnviadas() {

  const inicioDeHoje = new Date();
  inicioDeHoje.setHours(0, 0, 0, 0);
  const limite = new Date(inicioDeHoje);
  limite.setDate(limite.getDate() + 3);
  limite.setHours(23, 59, 59, 999);

  const receitas = await prisma.receita.findMany({
    where: {
      status: { in: ['PENDENTE', 'ATRASADA'] },
      gatewayReferencia: null,
      vencimento: { lte: limite },
    },
    include: {
      contrato: { include: { inquilino: true, kitnet: { include: { unidade: true } } } },
      inquilino: { include: { kitnet: { include: { unidade: true } } } },
    },
  });

  return receitas.map((r) => {
    const inquilino = r.inquilino || r.contrato?.inquilino;
    const kitnet = r.contrato?.kitnet || r.inquilino?.kitnet;
    const vencida = new Date(r.vencimento) < inicioDeHoje;
    return {
      titulo: inquilino?.nome || r.pagadorNome || '(sem inquilino vinculado)',
      detalhe: `${local(kitnet?.unidade?.nome, kitnet?.numero)} — ${vencida ? 'venceu' : 'vence'} em ${new Date(r.vencimento).toLocaleDateString('pt-BR')} — R$ ${Number(r.valor).toFixed(2)} — nunca enviada a banco`,
      locadorId: kitnet?.unidade?.locadorId || r.contrato?.locadorId || null,
    };
  });

}

// Só pode ocorrer pra locador com emiteNotaFiscalAutomatica=true (hoje
// só ARA) -- ver notaFiscalService.js.
async function notasFiscaisComErro() {

  const receitas = await prisma.receita.findMany({
    where: { notaFiscalStatus: { in: ['ERROR', 'ERRO_AGENDAMENTO'] } },
    include: {
      contrato: { include: { inquilino: true, kitnet: { include: { unidade: true } } } },
      inquilino: { include: { kitnet: { include: { unidade: true } } } },
    },
  });

  return receitas.map((r) => {
    const inquilino = r.inquilino || r.contrato?.inquilino;
    const kitnet = r.contrato?.kitnet || r.inquilino?.kitnet;
    return {
      titulo: inquilino?.nome || '(sem inquilino vinculado)',
      detalhe: `${local(kitnet?.unidade?.nome, kitnet?.numero)} — ${r.descricao} — ${r.notaFiscalErro || 'erro não detalhado'}`,
      locadorId: kitnet?.unidade?.locadorId || r.contrato?.locadorId || null,
    };
  });

}

// Receita PAGA, de locador com nota fiscal automática ligada, via
// Asaas, que nunca sequer tentou emitir (notaFiscalStatus ainda null
// -- se tivesse tentado e falhado, cairia em notasFiscaisComErro
// acima). Só considera pagamento com mais de 1 dia, pra não listar
// algo que ainda está no fire-and-forget de segundos do webhook.
// Reescrito em raw SQL (28/12/2026) -- a versão com include aninhado
// (contrato->inquilino, contrato->kitnet->unidade, inquilino->kitnet->
// unidade ao mesmo tempo) travava 15s+ nos testes isolados mesmo com
// pouco mais de 50 linhas de base; um join direto resolve tudo numa
// query só. locadorId já vem gravado na própria Receita (ver schema),
// com fallback pra kitnet/unidade só pro caso raro de estar vazio.
async function receitasPagasSemNotaFiscal() {

  const locadoresComNota = await prisma.locador.findMany({
    where: { emiteNotaFiscalAutomatica: true },
    select: { id: true },
  });
  if (locadoresComNota.length === 0) return [];
  const idsComNota = new Set(locadoresComNota.map((l) => l.id));

  const ontem = new Date(Date.now() - MS_DIA);

  const linhas = await prisma.$queryRaw`
    SELECT
      r.id, r."dataPagamento", r.descricao, r.valor, r."locadorId",
      i.nome AS "inquilinoDiretoNome",
      ci.nome AS "contratoInquilinoNome",
      k.numero AS "kitnetDiretoNumero", uk.nome AS "unidadeDiretoNome", uk."locadorId" AS "unidadeDiretoLocadorId",
      ck.numero AS "kitnetContratoNumero", uck.nome AS "unidadeContratoNome", uck."locadorId" AS "unidadeContratoLocadorId"
    FROM "Receita" r
    LEFT JOIN "Inquilino" i ON i.id = r."inquilinoId"
    LEFT JOIN "Kitnet" k ON k.id = i."kitnetId"
    LEFT JOIN "Unidade" uk ON uk.id = k."unidadeId"
    LEFT JOIN "Contrato" c ON c.id = r."contratoId"
    LEFT JOIN "Inquilino" ci ON ci.id = c."inquilinoId"
    LEFT JOIN "Kitnet" ck ON ck.id = c."kitnetId"
    LEFT JOIN "Unidade" uck ON uck.id = ck."unidadeId"
    WHERE r.status = 'PAGA'
      AND r."gatewayProvider" = 'ASAAS'
      AND r."notaFiscalId" IS NULL
      AND r."notaFiscalStatus" IS NULL
      AND r."dataPagamento" <= ${ontem}
  `;

  return linhas
    .map((r) => {
      const inquilino = r.inquilinoDiretoNome || r.contratoInquilinoNome;
      const unidadeNome = r.unidadeDiretoNome || r.unidadeContratoNome;
      const kitnetNumero = r.kitnetDiretoNumero || r.kitnetContratoNumero;
      const locadorId = r.locadorId || r.unidadeDiretoLocadorId || r.unidadeContratoLocadorId || null;
      return { r, inquilino, unidadeNome, kitnetNumero, locadorId };
    })
    .filter(({ locadorId }) => locadorId && idsComNota.has(locadorId))
    .map(({ r, inquilino, unidadeNome, kitnetNumero, locadorId }) => ({
      titulo: inquilino || '(sem inquilino vinculado)',
      detalhe: `${local(unidadeNome, kitnetNumero)} — ${r.descricao} — paga há ${diasAte(r.dataPagamento)} dias, nota fiscal nunca emitida`,
      locadorId,
    }));

}

// === Ocupação / Kitnets =============================================

async function kitnetsVazias() {

  const kitnets = await prisma.kitnet.findMany({
    where: { status: 'DISPONIVEL' },
    include: { unidade: { select: { nome: true, locadorId: true } } },
  });

  return kitnets.map((k) => ({
    titulo: local(k.unidade?.nome, k.numero),
    detalhe: k.vazioDesde ? `vazia há ${diasAte(k.vazioDesde)} dias` : 'vazia (sem data registrada)',
    locadorId: k.unidade?.locadorId || null,
  }));

}

// Mesmo critério de verificarVistoriasOrfasJob.js (metade 1: vistoria
// de entrega aberta cuja kitnet não está mais DISPONIVEL).
async function vistoriasDeEntregaOrfas() {

  const vistorias = await prisma.vistoria.findMany({
    where: {
      categoria: 'Entrega de kitnet vazia',
      status: { notIn: ['REALIZADA', 'CANCELADA'] },
      kitnet: { status: { not: 'DISPONIVEL' } },
    },
    include: { kitnet: { include: { unidade: { select: { nome: true, locadorId: true } } } } },
  });

  return vistorias.map((v) => ({
    titulo: local(v.kitnet?.unidade?.nome, v.kitnet?.numero),
    detalhe: '"Vistoria de entrega" ainda aberta, mas a kitnet já está ocupada de novo',
    locadorId: v.kitnet?.unidade?.locadorId || null,
  }));

}

async function contratosVencendoEmBreve() {

  const hoje = new Date();
  const em10dias = new Date(Date.now() + 10 * MS_DIA);

  const contratos = await prisma.contrato.findMany({
    where: { status: 'ATIVO', dataFim: { gte: hoje, lte: em10dias } },
    include: { inquilino: true, kitnet: { include: { unidade: { select: { nome: true, locadorId: true } } } } },
  });

  return contratos.map((c) => {
    const dias = Math.ceil((new Date(c.dataFim).getTime() - hoje.getTime()) / MS_DIA);
    return {
      titulo: c.inquilino?.nome || '(sem inquilino vinculado)',
      detalhe: `${local(c.kitnet?.unidade?.nome, c.kitnet?.numero)} — vence em ${dias} dia(s)`,
      locadorId: c.locadorId || c.kitnet?.unidade?.locadorId || null,
    };
  });

}

async function contratosVencidosSemDecisao() {

  const hoje = new Date();

  const contratos = await prisma.contrato.findMany({
    where: { status: 'ATIVO', dataFim: { lt: hoje } },
    include: { inquilino: true, kitnet: { include: { unidade: { select: { nome: true, locadorId: true } } } } },
  });

  return contratos.map((c) => ({
    titulo: c.inquilino?.nome || '(sem inquilino vinculado)',
    detalhe: `${local(c.kitnet?.unidade?.nome, c.kitnet?.numero)} — venceu há ${diasAte(c.dataFim)} dia(s), contrato ainda ATIVO`,
    locadorId: c.locadorId || c.kitnet?.unidade?.locadorId || null,
  }));

}

// === Solicitações ====================================================

// Mesmo critério de verificarSolicitacoesAtrasadasJob.js.
async function solicitacoesPrazoVencido() {

  const limite = new Date(Date.now() - 72 * 60 * 60 * 1000);

  const solicitacoes = await prisma.solicitacao.findMany({
    where: {
      status: { notIn: ['ATENDIDA', 'REJEITADA'] },
      prazo: { not: null, lte: limite },
    },
    include: { kitnet: { include: { unidade: { select: { nome: true, locadorId: true } } } }, unidade: { select: { nome: true, locadorId: true } } },
  });

  return solicitacoes.map((s) => {
    const unidade = s.kitnet?.unidade || s.unidade;
    return {
      titulo: `#${s.numero} — ${s.titulo}`,
      detalhe: `${local(unidade?.nome, s.kitnet?.numero)} — prazo vencido há ${diasAte(s.prazo)} dias`,
      locadorId: s.locadorId || unidade?.locadorId || null,
    };
  });

}

// Dado legado -- itens dados como concluído ANTES da validação de
// foto/vídeo obrigatória existir (ver concluirItem em
// solicitacaoService.js, pedido do usuário em 18/12/2026).
//
// `itensMidia` guarda o anexo em base64 (pode passar de 15-25MB por
// item, mesmo motivo já documentado em vistoriaService.js) -- nunca
// selecionar esse campo inteiro aqui. A consulta raw abaixo só pede o
// BOOLEANO "tem mídia nesse índice" (jsonb != 'null') pro Postgres
// calcular, sem transferir o conteúdo pra fora do banco.
async function solicitacoesItemSemMidia() {

  const linhas = await prisma.$queryRaw`
    SELECT
      s.id, s.numero, s.titulo, s."locadorId", s.itens,
      k.numero AS "kitnetNumero", uk.nome AS "unidadeKitnetNome", uk."locadorId" AS "unidadeKitnetLocadorId",
      us.nome AS "unidadeDiretaNome", us."locadorId" AS "unidadeDiretaLocadorId",
      COALESCE(
        (SELECT jsonb_agg(s."itensMidia"->i IS NOT NULL AND s."itensMidia"->i != 'null'::jsonb)
         FROM generate_series(0, jsonb_array_length(s.itens) - 1) i),
        '[]'::jsonb
      ) AS "midiaPresente"
    FROM "Solicitacao" s
    LEFT JOIN "Kitnet" k ON k.id = s."kitnetId"
    LEFT JOIN "Unidade" uk ON uk.id = k."unidadeId"
    LEFT JOIN "Unidade" us ON us.id = s."unidadeId"
    WHERE s.itens IS NOT NULL AND jsonb_typeof(s.itens) = 'array'
  `;

  const achados = [];

  for (const s of linhas) {
    const itens = Array.isArray(s.itens) ? s.itens : [];
    const midiaPresente = Array.isArray(s.midiaPresente) ? s.midiaPresente : [];
    const unidadeNome = s.unidadeKitnetNome || s.unidadeDiretaNome;
    const locadorId = s.locadorId || s.unidadeKitnetLocadorId || s.unidadeDiretaLocadorId || null;
    itens.forEach((item, idx) => {
      if (item?.concluido === true && !midiaPresente[idx]) {
        achados.push({
          titulo: `#${s.numero} — ${s.titulo}`,
          detalhe: `${local(unidadeNome, s.kitnetNumero)} — item "${item.descricao || item.nome || idx}" concluído sem foto/vídeo`,
          locadorId,
        });
      }
    });
  }

  return achados;

}

// Status finais de verdade (SOLICITADA/EM COTAÇÃO/AGUARDANDO COMPRA
// são "em aberto"; ATENDIDA/REJEITADA/FINALIZADA são encerradas -- ver
// SolicitacaoFilters.jsx e concluirItem em solicitacaoService.js).
// Limiar de 7 dias confirmado com o usuário em 28/12/2026 -- não
// existia job nenhum olhando pra isso antes.
async function solicitacoesPresasSemMovimento() {

  const limite = new Date(Date.now() - 7 * MS_DIA);

  const solicitacoes = await prisma.solicitacao.findMany({
    where: {
      status: { notIn: ['ATENDIDA', 'REJEITADA', 'FINALIZADA'] },
      updatedAt: { lte: limite },
    },
    include: { kitnet: { include: { unidade: { select: { nome: true, locadorId: true } } } }, unidade: { select: { nome: true, locadorId: true } } },
  });

  return solicitacoes.map((s) => {
    const unidade = s.kitnet?.unidade || s.unidade;
    return {
      titulo: `#${s.numero} — ${s.titulo} (${s.status})`,
      detalhe: `${local(unidade?.nome, s.kitnet?.numero)} — sem nenhuma atualização há ${diasAte(s.updatedAt)} dias`,
      locadorId: s.locadorId || unidade?.locadorId || null,
    };
  });

}

// Limiar de 3 dias confirmado com o usuário em 28/12/2026 -- não
// existia job nenhum olhando pra isso antes (aprovação por WhatsApp,
// ver responderAprovacao em solicitacaoService.js).
async function solicitacoesAprovacaoParada() {

  const limite = new Date(Date.now() - 3 * MS_DIA);

  const solicitacoes = await prisma.solicitacao.findMany({
    where: { aprovacaoStatus: 'AGUARDANDO', createdAt: { lte: limite } },
    include: { kitnet: { include: { unidade: { select: { nome: true, locadorId: true } } } }, unidade: { select: { nome: true, locadorId: true } } },
  });

  return solicitacoes.map((s) => {
    const unidade = s.kitnet?.unidade || s.unidade;
    return {
      titulo: `#${s.numero} — ${s.titulo}`,
      detalhe: `${local(unidade?.nome, s.kitnet?.numero)} — aguardando aprovação há ${diasAte(s.createdAt)} dias`,
      locadorId: s.locadorId || unidade?.locadorId || null,
    };
  });

}

// === Vistorias ========================================================

async function vistoriasAtrasadas() {

  const vistorias = await prisma.vistoria.findMany({
    where: { status: 'ATRASADA' },
    include: { unidade: { select: { nome: true, locadorId: true } }, kitnet: { include: { unidade: { select: { nome: true, locadorId: true } } } } },
  });

  return vistorias.map((v) => {
    const unidade = v.kitnet?.unidade || v.unidade;
    const ref = v.dataProxima || v.data;
    return {
      titulo: v.titulo,
      detalhe: `${local(unidade?.nome, v.kitnet?.numero)} — atrasada há ${ref ? diasAte(ref) : '?'} dias`,
      locadorId: unidade?.locadorId || null,
    };
  });

}

// Limiar de 7 dias confirmado com o usuário em 28/12/2026 -- o job
// existente (lembrarVistoriasPendentesJob.js) manda lembrete diário
// desde o primeiro dia em PENDENTE, então esse limiar aqui é só pra
// separar "normal" de "realmente emperrada".
async function vistoriasPendentesHaMuitoTempo() {

  const limite = new Date(Date.now() - 7 * MS_DIA);

  const vistorias = await prisma.vistoria.findMany({
    where: {
      status: 'PENDENTE',
      OR: [{ dataProxima: { lte: limite } }, { dataProxima: null, data: { lte: limite } }],
    },
    include: { unidade: { select: { nome: true, locadorId: true } }, kitnet: { include: { unidade: { select: { nome: true, locadorId: true } } } } },
  });

  return vistorias.map((v) => {
    const unidade = v.kitnet?.unidade || v.unidade;
    const ref = v.dataProxima || v.data;
    return {
      titulo: v.titulo,
      detalhe: `${local(unidade?.nome, v.kitnet?.numero)} — pendente há ${diasAte(ref)} dias sem execução`,
      locadorId: unidade?.locadorId || null,
    };
  });

}

// Lacuna real confirmada: não existe nenhuma validação travando
// conclusão de Vistoria sem fotosConclusao (diferente do caso já
// corrigido em Solicitacao).
// Reescrito em raw SQL (28/12/2026), mesmo motivo/padrão de
// solicitacoesItemSemMidia acima e de vistoriaService.contarFotosConclusao
// -- selecionar "fotosConclusao" (base64, pode passar de 15-25MB por
// vistoria) via Prisma normal travava 15s+ nos testes isolados;
// jsonb_array_length conta sem nunca trazer o conteúdo da foto.
async function vistoriasConcluidasSemFoto() {

  const linhas = await prisma.$queryRaw`
    SELECT
      v.id, v.titulo, v."concluidaEm",
      COALESCE(jsonb_array_length(v."fotosConclusao"), 0)::int AS "fotosCount",
      k.numero AS "kitnetNumero", uk.nome AS "unidadeKitnetNome", uk."locadorId" AS "unidadeKitnetLocadorId",
      uv.nome AS "unidadeDiretaNome", uv."locadorId" AS "unidadeDiretaLocadorId"
    FROM "Vistoria" v
    LEFT JOIN "Kitnet" k ON k.id = v."kitnetId"
    LEFT JOIN "Unidade" uk ON uk.id = k."unidadeId"
    LEFT JOIN "Unidade" uv ON uv.id = v."unidadeId"
    WHERE v."concluidaEm" IS NOT NULL
  `;

  return linhas
    .filter((v) => v.fotosCount === 0)
    .map((v) => {
      const unidadeNome = v.unidadeKitnetNome || v.unidadeDiretaNome;
      const locadorId = v.unidadeKitnetLocadorId || v.unidadeDiretaLocadorId || null;
      return {
        titulo: v.titulo,
        detalhe: `${local(unidadeNome, v.kitnetNumero)} — concluída há ${diasAte(v.concluidaEm)} dias, sem nenhuma foto de conclusão`,
        locadorId,
      };
    });

}

// === Contratos / Assinatura ===========================================

// Baseado em campos locais (sem chamar a API da Clicksign a cada
// request do relatório -- isso já é feito por
// verificarClicksignPendentesJob.js periodicamente). Limiar de 1 dia
// desde o envio confirmado com o usuário em 28/12/2026.
async function contratosPendentesAssinatura() {

  const limite = new Date(Date.now() - MS_DIA);

  const contratos = await prisma.contrato.findMany({
    where: { status: 'PENDENTE', clicksignEnvelopeId: { not: null }, clicksignEnviadoEm: { lte: limite } },
    include: { inquilino: true, kitnet: { include: { unidade: { select: { nome: true, locadorId: true } } } } },
  });

  return contratos.map((c) => ({
    titulo: c.inquilino?.nome || '(sem inquilino vinculado)',
    detalhe: `${local(c.kitnet?.unidade?.nome, c.kitnet?.numero)} — enviado pra assinatura há ${diasAte(c.clicksignEnviadoEm)} dias, ainda sem confirmação`,
    locadorId: c.locadorId || c.kitnet?.unidade?.locadorId || null,
  }));

}

async function contratosAtivosSemDocumento() {

  const contratos = await prisma.contrato.findMany({
    where: { status: 'ATIVO', arquivoDados: null, clicksignEnvelopeId: null },
    include: { inquilino: true, kitnet: { include: { unidade: { select: { nome: true, locadorId: true } } } } },
  });

  return contratos.map((c) => ({
    titulo: c.inquilino?.nome || '(sem inquilino vinculado)',
    detalhe: `${local(c.kitnet?.unidade?.nome, c.kitnet?.numero)} — contrato ativo sem nenhum documento assinado arquivado`,
    locadorId: c.locadorId || c.kitnet?.unidade?.locadorId || null,
  }));

}

// === Cadastro (travas já existentes -- não deveria ter ocorrência) ====

async function inquilinosCpfDuplicado() {

  const ativos = await prisma.inquilino.findMany({
    where: { ativo: true },
    select: { id: true, nome: true, cpf: true, kitnet: { include: { unidade: { select: { nome: true, locadorId: true } } } } },
  });

  const porCpf = new Map();
  for (const i of ativos) {
    if (!porCpf.has(i.cpf)) porCpf.set(i.cpf, []);
    porCpf.get(i.cpf).push(i);
  }

  const achados = [];
  for (const [cpf, lista] of porCpf) {
    if (lista.length > 1) {
      for (const i of lista) {
        achados.push({
          titulo: i.nome,
          detalhe: `${local(i.kitnet?.unidade?.nome, i.kitnet?.numero)} — CPF ${cpf} duplicado entre inquilinos ativos`,
          locadorId: i.kitnet?.unidade?.locadorId || null,
        });
      }
    }
  }

  return achados;

}

async function kitnetsComDoisInquilinosAtivos() {

  const kitnets = await prisma.kitnet.findMany({
    include: {
      unidade: { select: { nome: true, locadorId: true } },
      inquilinos: { where: { ativo: true }, select: { nome: true } },
    },
  });

  return kitnets
    .filter((k) => k.inquilinos.length > 1)
    .map((k) => ({
      titulo: local(k.unidade?.nome, k.numero),
      detalhe: `${k.inquilinos.length} inquilinos ativos ao mesmo tempo: ${k.inquilinos.map((i) => i.nome).join(', ')}`,
      locadorId: k.unidade?.locadorId || null,
    }));

}

// === Agregação ========================================================

const CATEGORIAS = [
  { id: 'financeiro_sem_tratativa', titulo: 'Receitas vencidas sem tratativa', fn: receitasAtivasSemTratativa },
  { id: 'financeiro_ex_inquilino', titulo: 'Dívidas de ex-inquilino sem tratativa', fn: receitasExInquilinoSemTratativa },
  { id: 'financeiro_nao_enviada', titulo: 'Cobranças nunca enviadas a banco', fn: cobrancasNuncaEnviadas },
  { id: 'financeiro_nota_erro', titulo: 'Notas fiscais com erro na emissão', fn: notasFiscaisComErro },
  { id: 'financeiro_sem_nota', titulo: 'Receitas pagas sem nota fiscal emitida', fn: receitasPagasSemNotaFiscal },
  { id: 'ocupacao_vazias', titulo: 'Kitnets vazias', fn: kitnetsVazias },
  { id: 'ocupacao_vistoria_orfa', titulo: 'Vistoria de entrega órfã', fn: vistoriasDeEntregaOrfas },
  { id: 'contrato_vencendo', titulo: 'Contratos vencendo em até 10 dias', fn: contratosVencendoEmBreve },
  { id: 'contrato_vencido', titulo: 'Contratos vencidos sem decisão', fn: contratosVencidosSemDecisao },
  { id: 'solicitacao_prazo', titulo: 'Solicitações com prazo vencido', fn: solicitacoesPrazoVencido },
  { id: 'solicitacao_sem_midia', titulo: 'Itens de solicitação concluídos sem foto/vídeo', fn: solicitacoesItemSemMidia },
  { id: 'solicitacao_parada', titulo: 'Solicitações paradas sem movimento', fn: solicitacoesPresasSemMovimento },
  { id: 'solicitacao_aprovacao', titulo: 'Solicitações aguardando aprovação há muito tempo', fn: solicitacoesAprovacaoParada },
  { id: 'vistoria_atrasada', titulo: 'Vistorias atrasadas', fn: vistoriasAtrasadas },
  { id: 'vistoria_pendente', titulo: 'Vistorias pendentes há muito tempo', fn: vistoriasPendentesHaMuitoTempo },
  { id: 'vistoria_sem_foto', titulo: 'Vistorias concluídas sem foto de conclusão', fn: vistoriasConcluidasSemFoto },
  { id: 'contrato_assinatura_pendente', titulo: 'Contratos pendentes de assinatura', fn: contratosPendentesAssinatura },
  { id: 'contrato_sem_documento', titulo: 'Contratos ativos sem documento assinado', fn: contratosAtivosSemDocumento },
  { id: 'cadastro_cpf_duplicado', titulo: 'CPF duplicado entre inquilinos ativos', fn: inquilinosCpfDuplicado },
  { id: 'cadastro_kitnet_dupla', titulo: 'Kitnet com mais de um inquilino ativo', fn: kitnetsComDoisInquilinosAtivos },
];

// Itens da lista original de 25 que ficaram de fora da v1, com o
// motivo -- mostrado na tela pra não passar a impressão de que foram
// esquecidos.
const NAO_IMPLEMENTADOS = [
  'Vistoria "Geral" com residência sem missão no ciclo atual -- lógica de ciclo por residência (VistoriaProgresso) é complexa demais pra simular com segurança sem rodar o job de verdade.',
  'Cliente Asaas com endereço incompleto -- exigiria chamar a API da Asaas por cliente a cada carregamento do relatório; já é corrigido automaticamente antes de cada emissão de nota fiscal (ver notaFiscalService.js).',
];

// `usuario` é req.usuario (ver authMiddleware.js) -- com locadorId
// definido (fixo no cadastro OU escolhido no seletor "conta de
// trabalho"), só devolve o(s) locador(es) escolhido(s). Sem isso o
// painel sempre misturava SH e ARA juntos, mesmo filtrando "conta SH"
// no topo (bug relatado pelo usuário em 29/12/2026) -- mesma regra de
// escopo que o resto do sistema já usa (ver escopoLocador.js).
async function gerar(usuario) {

  const todosLocadores = await prisma.locador.findMany({ select: { id: true, nome: true } });
  const locadores = usuario?.locadorId
    ? todosLocadores.filter((l) => l.id === usuario.locadorId)
    : todosLocadores;
  const nomePorId = new Map(locadores.map((l) => [l.id, l.nome.trim()]));

  const porLocador = new Map();
  for (const l of locadores) {
    porLocador.set(l.id, { locadorId: l.id, nomeLocador: nomePorId.get(l.id), categorias: [] });
  }

  // Timeout de segurança por categoria (28/12/2026) -- o Neon
  // (Postgres serverless) às vezes trava uma query específica por
  // 10-20s mesmo sendo trivial no banco (confirmado com EXPLAIN
  // ANALYZE: execução real sub-milissegundo; é flutuação de rede/
  // conexão do lado do Neon, o mesmo P1017 que o retry de
  // config/prisma.js já existe pra cobrir). Sem isso, UMA categoria
  // lenta travava a tela inteira de Não Conformidades. Categoria que
  // estourar o tempo fica de fora dessa carga (loga o aviso) em vez de
  // derrubar o relatório -- próximo carregamento tenta de novo.
  const TIMEOUT_CATEGORIA_MS = 20000;

  for (const categoria of CATEGORIAS) {

    let ocorrencias;
    try {
      ocorrencias = await Promise.race([
        categoria.fn(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), TIMEOUT_CATEGORIA_MS)),
      ]);
    } catch (erro) {
      console.warn(`[NaoConformidade] Categoria "${categoria.id}" falhou/demorou demais, pulando nesta carga:`, erro.message);
      continue;
    }

    if (ocorrencias.length === 0) continue;

    const porLocadorNessaCategoria = new Map();
    for (const o of ocorrencias) {
      if (!o.locadorId || !porLocador.has(o.locadorId)) continue;
      if (!porLocadorNessaCategoria.has(o.locadorId)) porLocadorNessaCategoria.set(o.locadorId, []);
      porLocadorNessaCategoria.get(o.locadorId).push({ titulo: o.titulo, detalhe: o.detalhe });
    }

    for (const [locadorId, itens] of porLocadorNessaCategoria) {
      porLocador.get(locadorId).categorias.push({
        id: categoria.id,
        titulo: categoria.titulo,
        quantidade: itens.length,
        itens,
      });
    }

  }

  return {
    porLocador: Object.fromEntries(
      [...porLocador.values()].map((l) => [l.locadorId, l])
    ),
    naoImplementados: NAO_IMPLEMENTADOS,
  };

}

module.exports = {
  gerar,
};
