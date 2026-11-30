const prisma = require('../config/prisma');
const vistoriaService = require('../services/vistoriaService');
const corteVistoriaService = require('../services/corteVistoriaService');
const diaUtil = require('../utils/diaUtil');

/*
  Terceiro (e último) estágio da escalada de corte de água/energia
  (pedido do usuário em 18/11/2026, prazo ajustado em 26/11/2026, etapa
  do meio inserida em 27/11/2026). verificarAtrasoCorteJob.js cuida do
  primeiro (3 dias ÚTEIS do vencimento -> "REALIZAR CORTE DE ÁGUA E
  ENERGIA") e verificarFecharPortaCorteJob.js cuida do segundo (5 dias
  úteis -> "FECHAR PORTA COM GRADE"). Esse aqui cuida do terceiro: 7
  dias ÚTEIS do VENCIMENTO -> "FAZER DESOCUPAÇÃO DE IMÓVEL", que ao ser
  Realizada encerra o contrato e libera a kitnet sozinha.

  Ajustado em 30/11/2026 (pedido do usuário): os 3 prazos (3/5/7 dias
  úteis) são FIXOS, contados sempre do vencimento original -- não em
  cascata a partir de quando a etapa anterior foi concluída. Antes
  disso, esse estágio só começava a contar depois de portaFechadaEm, o
  que deixava o total passar de 7 dias se o zelador demorasse em
  qualquer etapa anterior. Esse campo (portaFechadaEm) continua sendo
  gravado, só não é mais usado como gatilho -- é só registro/histórico
  de quando aconteceu de verdade (ver vistoriaService.atualizar).
  vistoriaEsvaziarCriadaEm evita criar duas vezes pra mesma Receita.
*/
const resolverResponsavelZelador = async () => {

  const zeladores = await prisma.usuario.findMany({
    where: { ativo: true, perfil: { nome: 'ZELADOR' } },
    select: { nome: true },
    orderBy: { nome: 'asc' },
  });

  if (zeladores.length === 0) return 'Zelador';

  return zeladores.map((z) => z.nome).join(', ');

};

module.exports = async () => {

  const agora = new Date();

  // Pré-filtro solto (7 dias corridos) -- a conta exata de 7 dias
  // ÚTEIS é feita depois com diaUtil.
  const limite = new Date(agora);
  limite.setDate(limite.getDate() - 7);

  const candidatas = await prisma.receita.findMany({
    where: {
      status: 'ATRASADA',
      categoria: 'Aluguel',
      vencimento: { lte: limite },
      vistoriaEsvaziarId: null,
      gatewayReferencia: { not: null },
      // Mesma trava de verificarAtrasoCorteJob.js -- nunca esvaziar a
      // kitnet de quem já não é mais inquilino (contrato já encerrado
      // por outro caminho).
      OR: [
        { contratoId: null },
        { contrato: { status: { not: "ENCERRADO" } } },
      ],
    },
    include: {
      contrato: { include: { inquilino: true, kitnet: true, unidade: true } },
      inquilino: { include: { kitnet: { include: { unidade: true } } } },
    },
  });

  if (candidatas.length === 0) return;

  const feriadosSet = await diaUtil.obterFeriadosSet([agora.getFullYear(), agora.getFullYear() + 1]);

  const receitas = candidatas.filter(
    (receita) => diaUtil.adicionarDiasUteis(new Date(receita.vencimento), 7, feriadosSet) <= agora
  );

  if (receitas.length === 0) return;

  console.log(`[JOB] Criando vistoria de "desocupação de imóvel" pra ${receitas.length} cobrança(s) vencida(s) há 7 dias úteis+...`);

  const responsavel = await resolverResponsavelZelador();

  let criadas = 0;

  for (const receita of receitas) {

    const kitnet = receita.contrato?.kitnet || receita.inquilino?.kitnet;
    const unidade = receita.contrato?.unidade || receita.inquilino?.kitnet?.unidade;
    const inquilino = receita.inquilino || receita.contrato?.inquilino;

    if (!kitnet || !unidade) continue;

    // Já existe uma "desocupação" aberta pra essa mesma kitnet -- não
    // cria outra, mesma trava de verificarAtrasoCorteJob.js.
    const jaTemDesocupacaoAberta = await prisma.vistoria.findFirst({
      where: { kitnetId: kitnet.id, titulo: corteVistoriaService.TITULO_FAZER_DESOCUPACAO, status: { notIn: ['CANCELADA', 'REALIZADA'] } },
      select: { id: true },
    });

    if (jaTemDesocupacaoAberta) continue;

    try {

      // Mesmo prazo de 3 dias ÚTEIS do primeiro estágio pro zelador
      // executar a missão -- sem responder até lá, o job de status
      // (atualizarStatusVistoriasJob) já vira ATRASADA sozinho.
      const dataProxima = diaUtil.adicionarDiasUteis(new Date(), 3, feriadosSet);

      const vistoria = await vistoriaService.criar({
        titulo: corteVistoriaService.TITULO_FAZER_DESOCUPACAO,
        descricao: `Cobrança de ${inquilino?.nome || 'inquilino'} (R$ ${Number(receita.valor).toFixed(2)}, venceu em ${new Date(receita.vencimento).toLocaleDateString('pt-BR')}) vencida há 7 dias úteis+ e continua sem quitação. Conforme o contrato, o imóvel deve ser desocupado.`,
        unidadeId: unidade.id,
        kitnetId: kitnet.id,
        categoria: 'Cobrança',
        criticidade: 'Crítica',
        periodicidade: 'Única',
        responsavel,
        status: 'PENDENTE',
        data: new Date(),
        dataProxima,
      });

      await prisma.receita.update({
        where: { id: receita.id },
        data: { vistoriaEsvaziarCriadaEm: new Date(), vistoriaEsvaziarId: vistoria.id },
      });

      criadas++;

    } catch (erro) {

      console.error(`[JOB] Erro ao criar vistoria de desocupação de imóvel da receita ${receita.id}:`, erro.message);

    }

  }

  console.log(`[JOB] ${criadas} vistoria(s) de "desocupação de imóvel" criada(s).`);

};
