const prisma = require('../config/prisma');
const vistoriaService = require('../services/vistoriaService');
const corteVistoriaService = require('../services/corteVistoriaService');
const diaUtil = require('../utils/diaUtil');

/*
  Etapa do MEIO da escalada de corte de água/energia (pedido do usuário
  em 27/11/2026, inserida entre as duas que já existiam) --
  verificarAtrasoCorteJob.js cuida do primeiro estágio (atraso 3 dias
  úteis -> vistoria "REALIZAR CORTE DE ÁGUA E ENERGIA"). Esse aqui cuida
  do segundo: 5 dias ÚTEIS do VENCIMENTO (não da conclusão do estágio
  anterior) -> dispara a vistoria "FECHAR PORTA COM GRADE".

  Ajustado em 30/11/2026 (pedido do usuário): os 3 prazos da escalada
  (3/5/7 dias úteis) são FIXOS, contados sempre do vencimento original
  -- não em cascata a partir de quando o zelador realizou a etapa
  anterior. Antes disso, "fechar porta" só começava a contar depois de
  corteRealizadoEm, o que deixava o total passar de 7 dias se o
  zelador demorasse em qualquer etapa. Esse campo (corteRealizadoEm)
  continua sendo gravado, só não é mais usado como gatilho -- é só
  registro/histórico de quando aconteceu de verdade (ver
  vistoriaService.atualizar). vistoriaPortaCriadaEm evita criar duas
  vezes pra mesma Receita.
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

  // Pré-filtro solto (5 dias corridos) -- a conta exata de 5 dias
  // ÚTEIS é feita depois com diaUtil.
  const limite = new Date(agora);
  limite.setDate(limite.getDate() - 5);

  const candidatas = await prisma.receita.findMany({
    where: {
      status: 'ATRASADA',
      categoria: 'Aluguel',
      vencimento: { lte: limite },
      vistoriaPortaId: null,
      gatewayReferencia: { not: null },
      // Mesma trava de verificarAtrasoCorteJob.js -- nunca fechar a
      // porta de quem já não é mais inquilino (contrato já encerrado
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
    (receita) => diaUtil.adicionarDiasUteis(new Date(receita.vencimento), 5, feriadosSet) <= agora
  );

  if (receitas.length === 0) return;

  console.log(`[JOB] Criando vistoria de "fechar porta com grade" pra ${receitas.length} cobrança(s) vencida(s) há 5 dias úteis+...`);

  const responsavel = await resolverResponsavelZelador();

  let criadas = 0;

  for (const receita of receitas) {

    const kitnet = receita.contrato?.kitnet || receita.inquilino?.kitnet;
    const unidade = receita.contrato?.unidade || receita.inquilino?.kitnet?.unidade;
    const inquilino = receita.inquilino || receita.contrato?.inquilino;

    if (!kitnet || !unidade) continue;

    // Já existe um "fechar porta" aberto pra essa mesma kitnet -- não
    // cria outro, mesma trava dos outros estágios.
    const jaTemPortaAberta = await prisma.vistoria.findFirst({
      where: { kitnetId: kitnet.id, titulo: corteVistoriaService.TITULO_FECHAR_PORTA, status: { notIn: ['CANCELADA', 'REALIZADA'] } },
      select: { id: true },
    });

    if (jaTemPortaAberta) continue;

    try {

      // Mesmo prazo de 3 dias úteis dos outros estágios pro zelador
      // executar a missão -- sem responder até lá, o job de status
      // (atualizarStatusVistoriasJob) já vira ATRASADA sozinho.
      const dataProxima = diaUtil.adicionarDiasUteis(new Date(), 3, feriadosSet);

      const vistoria = await vistoriaService.criar({
        titulo: corteVistoriaService.TITULO_FECHAR_PORTA,
        descricao: `Cobrança de ${inquilino?.nome || 'inquilino'} (R$ ${Number(receita.valor).toFixed(2)}, venceu em ${new Date(receita.vencimento).toLocaleDateString('pt-BR')}) vencida há 5 dias úteis+ e continua sem quitação. Conforme o contrato, a porta da kitnet deve ser fechada com grade.`,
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
        data: { vistoriaPortaCriadaEm: new Date(), vistoriaPortaId: vistoria.id },
      });

      criadas++;

    } catch (erro) {

      console.error(`[JOB] Erro ao criar vistoria de "fechar porta com grade" da receita ${receita.id}:`, erro.message);

    }

  }

  console.log(`[JOB] ${criadas} vistoria(s) de "fechar porta com grade" criada(s).`);

};
