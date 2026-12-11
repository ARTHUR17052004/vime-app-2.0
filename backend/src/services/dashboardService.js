const prisma = require('../config/prisma');

const {
  filtroUnidade,
  filtroKitnet,
  filtroContrato,
  filtroInquilino,
  filtroReceita,
  filtroSolicitacao,
} = require('../utils/escopoLocador');

const resumo = async (usuario) => {

  // "ativo: true" -- sem isso, conta também o inquilino antigo que já
  // saiu da kitnet (o registro fica no banco pra manter histórico, só
  // deixa de ser o ativo quando o novo inquilino entra), inflando o
  // número acima da quantidade real de kitnets. Bug real reportado em
  // 01/12/2026: card mostrava 84 inquilinos pra locadora "SH" com
  // só 82 kitnets.
  const inquilinos = await prisma.inquilino.count({
    where: { ativo: true, kitnet: { unidade: filtroUnidade(usuario) } }
  });

  const unidades = await prisma.unidade.count({
    where: filtroUnidade(usuario)
  });

  const kitnets = await prisma.kitnet.count({
    where: filtroKitnet(usuario)
  });

  // "Locadores" no card de resumo é só um contador de referência --
  // pra quem está restrito a um locador, o número certo é sempre 1.
  const locadores = usuario?.locadorId
    ? 1
    : await prisma.locador.count();

  const contratosAtivos = await prisma.contrato.count({
    where: { ...filtroContrato(usuario), status: 'ATIVO' }
  });

  const contratosVencendo = 0;

  const inadimplentes = await prisma.contrato.count({
    where: { ...filtroContrato(usuario), status: 'INADIMPLENTE' }
  });

  // Solicitações não têm nenhum vínculo com kitnet/unidade/locador no
  // banco -- não tem como restringir por locador, então continuam
  // visíveis pra todo mundo (mesmo comportamento de sempre).
  const solicitacoesPendentes = await prisma.solicitacao.count({
    where: {
      ...filtroSolicitacao(usuario),
      status: {
        notIn: ['ATENDIDA', 'REJEITADA']
      }
    }
  });

  const receitas = await prisma.receita.findMany({
    where: { ...filtroReceita(usuario), status: 'PENDENTE' }
  });

  const receitaMensal = receitas.reduce((total, receita) => {
    return total + receita.valor;
  }, 0);

  // "status" é o campo que a tela de Kitnets mostra e deixa editar
  // direto -- usar ele aqui em vez de "ocupada" evita o dashboard
  // ficar dessincronizado quando o status é alterado manualmente.
  const kitnetsOcupadas = await prisma.kitnet.count({
    where: { ...filtroKitnet(usuario), status: 'OCUPADA' }
  });

  const ocupacao =
    kitnets > 0
      ? Math.round((kitnetsOcupadas / kitnets) * 100)
      : 0;

  return {
    inquilinos,
    unidades,
    kitnets,
    locadores,
    receitaMensal,
    ocupacao,
    contratosAtivos,
    contratosVencendo,
    inadimplentes,
    solicitacoesPendentes
  };
};

const STATUS_ATIVIDADE = {
  SOLICITADA: 'solicitada',
  'EM COTAÇÃO': 'em cotação',
  'AGUARDANDO COMPRA': 'aguardando compra',
  ATENDIDA: 'atendida',
  REJEITADA: 'rejeitada'
};

// Solicitações também não têm vínculo com locador -- ver comentário em
// resumo() acima.
const atividades = async (usuario) => {

  const solicitacoes = await prisma.solicitacao.findMany({
    where: filtroSolicitacao(usuario),
    take: 10,
    orderBy: {
      updatedAt: 'desc'
    }
  });

  return solicitacoes.map(item => ({
    id: item.id,
    tipo: 'SOLICITACAO',
    descricao: `${item.numero} · ${item.titulo}`,
    data: item.updatedAt,
    status: STATUS_ATIVIDADE[item.status] || item.status,
    link: `/solicitacoes/${item.id}`
  }));
};

const alertas = async (usuario) => {

  const lista = [];

  const hoje = new Date();

  const em10Dias = new Date();
  em10Dias.setDate(em10Dias.getDate() + 10);

  const contratosVencendo = await prisma.contrato.findMany({
    where: {
      ...filtroContrato(usuario),
      status: 'ATIVO',
      dataFim: {
        not: null,
        gte: hoje,
        lte: em10Dias
      }
    },
    include: {
      inquilino: true,
      kitnet: true
    },
    orderBy: {
      dataFim: 'asc'
    }
  });

  contratosVencendo.forEach((contrato) => {

    const dias = Math.max(
      0,
      Math.ceil((new Date(contrato.dataFim) - hoje) / (1000 * 60 * 60 * 24))
    );

    lista.push({
      id: `contrato-vencendo-${contrato.id}`,
      titulo: `Contrato de ${contrato.inquilino?.nome || 'inquilino'} vence em ${dias} dia(s)`,
      descricao: `Kitnet ${contrato.kitnet?.nome || contrato.kitnet?.numero || '-'} — vencimento em ${new Date(contrato.dataFim).toLocaleDateString('pt-BR')}.`,
      data: new Date(contrato.dataFim).toLocaleDateString('pt-BR'),
      link: `/contratos/${contrato.id}`
    });

  });

  const cobrancasAtrasadas = await prisma.receita.count({
    where: { ...filtroReceita(usuario), status: 'ATRASADA' }
  });

  if (cobrancasAtrasadas > 0) {
    lista.push({
      id: 'cobrancas-atrasadas',
      titulo: `${cobrancasAtrasadas} cobrança(s) atrasada(s)`,
      descricao: 'Confira em Financeiro quais receitas estão em atraso.',
      data: '',
      link: '/financeiro'
    });
  }

  return lista;
};

// Pro card "Ocupação das residências" do mobile poder abrir cada
// residência e mostrar Ocupadas/Vagas/Em atraso dela -- "em atraso" é
// kitnet OCUPADA cujo contrato/inquilino atual tem uma Receita de
// Aluguel com status ATRASADA (mesmo campo que Financeiro e os jobs
// de cobrança já usam, mantido sozinho por verificarVencimentosJob).
// Não é um status da própria Kitnet -- por isso não dá pra só filtrar
// por "status", precisa cruzar com Receita.
const ocupacaoPorResidencia = async (usuario) => {

  const unidades = await prisma.unidade.findMany({
    where: filtroUnidade(usuario),
    select: {
      id: true,
      nome: true,
      kitnetsRelacionadas: {
        where: filtroKitnet(usuario),
        select: { id: true, status: true, nome: true, numero: true },
      },
    },
    orderBy: { nome: 'asc' },
  });

  const kitnetIdsOcupadas = unidades.flatMap((u) =>
    u.kitnetsRelacionadas.filter((k) => k.status === 'OCUPADA').map((k) => k.id)
  );

  // Lista COMPLETA de moradores (toda kitnet ocupada, não só quem tem
  // pendência) -- pedido do usuário em 01/12/2026: quer ver todo mundo
  // ali dentro, com o status de cada um (Atrasada/Em aberto/Em dia), não
  // só um recorte de quem está com problema.
  const [inquilinosAtivos, receitasPendentesOuAtrasadas] = await Promise.all([

    prisma.inquilino.findMany({
      // kitnetIdsOcupadas já vem só das kitnets que passaram por
      // filtroKitnet/filtroUnidade acima, mas repete o filtro de
      // locador aqui também, explícito -- cada perfil só pode ver a
      // quantidade/lista do SEU locador (ARA só ARA, SH só SH), nunca
      // confiar só numa lista de IDs já filtrada antes. Mesmo cuidado
      // do fix de vazamento de locador via JWT.
      where: { ...filtroInquilino(usuario), kitnetId: { in: kitnetIdsOcupadas }, ativo: true },
      select: { nome: true, kitnetId: true },
    }),

    // ATRASADA (venceu, não pagou) + PENDENTE (ainda não pagou, vencida
    // ou não) -- mesma definição de status que Financeiro já usa, sem
    // nenhum corte de data: o usuário quer ver TODO mundo, não só quem
    // vence logo.
    prisma.receita.findMany({
      where: { ...filtroReceita(usuario), categoria: 'Aluguel', status: { in: ['ATRASADA', 'PENDENTE'] } },
      select: {
        status: true,
        valor: true,
        vencimento: true,
        contrato: { select: { kitnetId: true, inquilino: { select: { nome: true } } } },
        inquilino: { select: { kitnetId: true, nome: true } },
      },
    }),

  ]);

  const inquilinoPorKitnet = new Map(inquilinosAtivos.map((i) => [i.kitnetId, i.nome]));

  // Por kitnet, guarda só a pendência mais relevante -- "Atrasada" tem
  // prioridade sobre "Pendente" se as duas existirem juntas (não
  // deveria: cobrancaRecorrenteService nunca empilha uma Aluguel em
  // cima da anterior sem pagar, mas não custa ser defensivo aqui).
  const pendenciaPorKitnet = new Map();

  for (const receita of receitasPendentesOuAtrasadas) {

    const kitnetId = receita.contrato?.kitnetId || receita.inquilino?.kitnetId;
    if (!kitnetId) continue;

    const existente = pendenciaPorKitnet.get(kitnetId);
    if (existente?.status === 'ATRASADA' && receita.status === 'PENDENTE') continue;

    pendenciaPorKitnet.set(kitnetId, {
      status: receita.status,
      inquilinoNome: receita.inquilino?.nome || receita.contrato?.inquilino?.nome || null,
      valor: receita.valor,
      vencimento: receita.vencimento,
    });

  }

  return unidades.map((unidade) => {

    let ocupadas = 0;
    let vagas = 0;
    let emAtraso = 0;
    const moradores = [];

    for (const kitnet of unidade.kitnetsRelacionadas) {

      if (kitnet.status !== 'OCUPADA') {
        // "Em atraso" só vale pra quem ainda MORA lá -- uma dívida de
        // ex-inquilino (contrato já ENCERRADO, mas a cobrança de antes
        // dele sair continua ATRASADA pra cobrança) não pode fazer a
        // kitnet, já DISPONIVEL de novo, sumir da contagem de Vagas.
        // Bug relatado em 23/11/2026: total de Vazias (contagem direta
        // por status) batia 8, mas a soma de "Vagas" por residência
        // dava só 3 -- 5 kitnets vazias tinham dívida de ex-inquilino
        // ainda em aberto e caíam aqui antes de chegar no DISPONIVEL.
        if (kitnet.status === 'DISPONIVEL') {
          vagas++;
          // Vazia entra na lista também -- pedido do usuário em
          // 01/12/2026: quer ver a kitnet vazia ali junto, só que sem
          // inquilino/selo de atraso (o front mostra "Disponível" no
          // lugar do nome e esconde o selo pra esse status).
          moradores.push({
            kitnetId: kitnet.id,
            kitnetNome: kitnet.nome || kitnet.numero,
            inquilinoNome: null,
            status: 'DISPONIVEL',
            valor: null,
            vencimento: null,
          });
        }
        continue;
      }

      const pendencia = pendenciaPorKitnet.get(kitnet.id);

      if (pendencia?.status === 'ATRASADA') emAtraso++;
      else ocupadas++;

      moradores.push({
        kitnetId: kitnet.id,
        kitnetNome: kitnet.nome || kitnet.numero,
        inquilinoNome: pendencia?.inquilinoNome || inquilinoPorKitnet.get(kitnet.id) || null,
        status: pendencia?.status || 'EM_DIA',
        valor: pendencia?.valor ?? null,
        vencimento: pendencia?.vencimento ?? null,
      });

    }

    // Atrasada primeiro (mais urgente), depois Pendente, depois Em dia,
    // Disponível (vazia) por último; dentro de Atrasada/Pendente,
    // vencimento mais antigo primeiro.
    const PRIORIDADE = { ATRASADA: 0, PENDENTE: 1, EM_DIA: 2, DISPONIVEL: 3 };
    moradores.sort((a, b) => {
      if (a.status !== b.status) return PRIORIDADE[a.status] - PRIORIDADE[b.status];
      if (a.status === 'EM_DIA' || a.status === 'DISPONIVEL') return (a.kitnetNome || '').localeCompare(b.kitnetNome || '', 'pt-BR', { numeric: true });
      return new Date(a.vencimento) - new Date(b.vencimento);
    });

    const total = unidade.kitnetsRelacionadas.length;

    return {
      id: unidade.id,
      nome: unidade.nome,
      totalKitnets: total,
      ocupadas,
      vagas,
      emAtraso,
      percentual: total > 0 ? Math.round((ocupadas / total) * 100) : 0,
      moradores,
    };

  });

};

const ocupacao = async (usuario) => {

  const total = await prisma.kitnet.count({
    where: filtroKitnet(usuario)
  });

  const ocupadas = await prisma.kitnet.count({
    where: { ...filtroKitnet(usuario), status: 'OCUPADA' }
  });

  // Mesma regra da tela de Kitnets ("Vazias" = status DISPONIVEL): kitnet em
  // manutenção não conta como vazia.
  const vazias = await prisma.kitnet.count({
    where: { ...filtroKitnet(usuario), status: 'DISPONIVEL' }
  });

  const porResidencia = await ocupacaoPorResidencia(usuario);

  return {
    ocupadas,
    vazias,
    percentual: total > 0
      ? Math.round((ocupadas / total) * 100)
      : 0,
    porResidencia,
  };
};

const financeiro = async (usuario) => {

  const receitas = await prisma.receita.findMany({
    where: filtroReceita(usuario)
  });

  // "Recebido" é só do MÊS ATUAL (por dataPagamento, não por
  // vencimento) -- esse número precisa voltar pra zero sozinho todo
  // dia 1, senão vira uma soma de tudo que já foi pago desde que o
  // sistema existe, sem servir pra acompanhar o mês corrente. Pendente
  // e atrasado continuam sendo "o que está em aberto agora", sem
  // recorte de mês -- não fazem sentido zerar (uma cobrança atrasada
  // de 3 meses atrás continua atrasada hoje).
  const inicioMes = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const inicioProximoMes = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1);

  let recebido = 0;
  let pendente = 0;
  let atrasado = 0;
  let atrasadoQtd = 0;
  let cancelado = 0;

  receitas.forEach(r => {

    if (r.status === 'PAGA') {
      // Data de CRÉDITO (quando o dinheiro caiu na conta), não a de
      // pagamento -- ver mesmo ajuste em contaPagamentoService.recebidoDoMes.
      const dataEfetiva = r.dataCredito || r.dataPagamento;
      const data = dataEfetiva ? new Date(dataEfetiva) : null;
      if (data && data >= inicioMes && data < inicioProximoMes) {
        recebido += Number(r.valorLiquido ?? r.valor);
      }
    }

    if (r.status === 'PENDENTE')
      pendente += r.valor;

    if (r.status === 'ATRASADA') {
      atrasado += r.valor;
      atrasadoQtd += 1;
    }

    if (r.status === 'CANCELADA')
      cancelado += r.valor;

  });

  return {
    recebido,
    pendente,
    atrasado,
    // Quantidade (não valor) de receitas "Atrasada" -- card "Vencimentos"
    // do Dashboard mobile usa isso, não o valor em R$.
    atrasadoQtd,
    cancelado
  };
};

const MESES = [
  'Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun',
  'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'
];

const receitasMensais = async (ano, usuario) => {

  const receitas = await prisma.receita.findMany({
    where: {
      ...filtroReceita(usuario),
      vencimento: {
        gte: new Date(`${ano}-01-01`),
        lte: new Date(`${ano}-12-31`)
      }
    }
  });

  const totais = new Array(12).fill(0);

  receitas.forEach(r => {
    if (!r.vencimento) return;

    const mes = new Date(r.vencimento).getMonth();

    totais[mes] += r.valor;
  });

  return MESES.map((mes, index) => ({
    mes,
    receita: totais[index]
  }));
};

module.exports = {
  resumo,
  atividades,
  alertas,
  ocupacao,
  financeiro,
  receitasMensais
};
