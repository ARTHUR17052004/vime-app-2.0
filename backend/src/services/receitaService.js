const prisma = require('../config/prisma');
const { paraDataOuNull } = require('../utils/data');
const { filtroReceita } = require('../utils/escopoLocador');
const { emitirAtualizacao } = require('../socket');
const diaUtil = require('../utils/diaUtil');

const logService = require('./logService');
const auditoriaService = require('./auditoriaService');
const campoObrigatorioService = require('./campoObrigatorioService');
const contaPagamentoService = require('./contaPagamentoService');
const notificacaoService = require('./notificacaoService');
const corteVistoriaService = require('./corteVistoriaService');
const gatewayPagamentoService = require('./gatewayPagamentoService');
const asaasService = require('./asaasService');
const { doContrato, doInquilino, daReceita: locadorIdDaReceita } = require('../utils/locadorDeRegistro');
const { diffCampos, formatarValor } = require('../utils/diffCampos');

const CAMPOS_RECEITA = {
  descricao: 'descrição',
  categoria: 'categoria',
  valor: { rotulo: 'valor', tipo: 'moeda' },
  vencimento: { rotulo: 'vencimento', tipo: 'data' },
  dataPagamento: { rotulo: 'data de pagamento', tipo: 'data' },
  status: 'status',
  pagadorNome: 'pagador',
};

const locadorDaReceita = async (dados) => {
  if (dados.contratoId) {
    const l = await doContrato(dados.contratoId);
    if (l) return l;
  }
  if (dados.inquilinoId) return doInquilino(dados.inquilinoId);
  return null;
};

// Multa/juros por atraso configurados na CONTA que processa a
// cobrança (campo "Multa"/"Juros" dela, em %) -- usados como padrão de
// toda cobrança nova processada por essa conta, a menos que a receita
// já tenha um valor próprio definido (ex.: negociação pontual via
// Asaas Transações -> Editar).
//
// Era no cadastro do Locador antes (bug relatado em 10/11/2026: "as
// cobranças estão vindo sem juros e multa por atraso" -- sem isso,
// NENHUMA cobrança saía com multa/juros). Trocado em 16/11/2026 pra
// vir da conta: é ela que processa o boleto de verdade, e cada
// conta/banco pode cobrar um percentual diferente -- um locador com
// mais de uma conta (ex.: BB numa kitnet, Efí noutra) não tem como ter
// só um multa/juros válido pra todas.
const multaJurosPadrao = (conta) => ({
  multaValor: conta?.multa ?? null,
  jurosValor: conta?.juros ?? null,
});

// Trava duplicata de Aluguel: mesmo inquilino (ou mesmo pagador avulso,
// pelo CPF) com cobrança vencendo no MESMO mês não pode ganhar uma
// segunda -- ÚNICA função de verdade pra essa checagem, usada aqui na
// criação manual (Nova Receita/Nova Cobrança) E pelos dois motores
// automáticos (cobrancaRecorrenteService, gerarRecorrenciaReceitasJob).
// Antes cada um tinha sua própria checagem solta, cada uma enxergando
// só o SEU jeito de vínculo (Contrato ou Inquilino direto) -- foi
// exatamente isso que causou 29 "Aluguel" duplicados em 11/2026,
// porque o motor de Contrato não via a cobrança já criada por
// Inquilino (e vice-versa). Agora resolve sempre o inquilino de
// verdade (direto ou via contrato.inquilinoId) e cruza os dois lados.
// Cancelada nunca conta -- não é cobrança "em aberto" nenhuma (sem
// isso, uma duplicata cancelada travava pra sempre a geração do mês
// seguinte, mesmo a cobrança de verdade já estando paga). Só olha a
// categoria "Aluguel" -- Multa/Taxa/Outros podem ter mais de um
// lançamento legítimo no mesmo mês. `ignorarId`: pra reusar isto numa
// edição, sem a própria receita contar contra si mesma.
// `cliente` (opcional, 3º parâmetro): por padrão usa o `prisma` global,
// mas os dois motores automáticos (cobrancaRecorrenteService,
// gerarRecorrenciaReceitasJob) passam uma transação (`tx`) com trava de
// banco por trás -- ver comentário em gerarCobrancaParaContrato sobre o
// bug de 01/12/2026 (cobrança em dobro se dois backends rodarem o job
// ao mesmo tempo). Sem isso, essa checagem e o create() que vem depois
// não são atômicos: dois processos podem ler "não existe" ao mesmo
// tempo e cada um criar a sua.
const existeAluguelDuplicado = async (dados, { ignorarId } = {}, cliente = prisma) => {

  if (dados.categoria !== 'Aluguel' || !dados.vencimento) return false;

  const vencimento = new Date(dados.vencimento);
  const inicioMes = new Date(vencimento.getFullYear(), vencimento.getMonth(), 1);
  const inicioProximoMes = new Date(vencimento.getFullYear(), vencimento.getMonth() + 1, 1);

  // Cobrança avulsa (sem inquilino nem contrato) -- só cruza por CPF
  // do pagador, como já era.
  if (!dados.inquilinoId && !dados.contratoId) {

    if (!dados.pagadorCpf) return false;

    const existente = await cliente.receita.findFirst({
      where: {
        categoria: 'Aluguel',
        status: { not: 'CANCELADA' },
        vencimento: { gte: inicioMes, lt: inicioProximoMes },
        pagadorCpf: dados.pagadorCpf,
        ...(ignorarId ? { id: { not: ignorarId } } : {}),
      },
    });

    return Boolean(existente);

  }

  let inquilinoReal = dados.inquilinoId || null;

  if (!inquilinoReal && dados.contratoId) {
    const contrato = await cliente.contrato.findUnique({
      where: { id: dados.contratoId },
      select: { inquilinoId: true },
    });
    inquilinoReal = contrato?.inquilinoId || null;
  }

  if (!inquilinoReal) return false;

  const contratosDoInquilino = await cliente.contrato.findMany({
    where: { inquilinoId: inquilinoReal },
    select: { id: true },
  });

  const existente = await cliente.receita.findFirst({
    where: {
      categoria: 'Aluguel',
      status: { not: 'CANCELADA' },
      vencimento: { gte: inicioMes, lt: inicioProximoMes },
      ...(ignorarId ? { id: { not: ignorarId } } : {}),
      OR: [
        { inquilinoId: inquilinoReal },
        ...(contratosDoInquilino.length > 0
          ? [{ contratoId: { in: contratosDoInquilino.map((c) => c.id) } }]
          : []),
      ],
    },
  });

  return Boolean(existente);

};

// Mesma ideia de locadorDaReceita, mas pra descobrir a KITNET -- um
// locador pode ter várias contas (ex.: SH com BB-H, BB-S e Efí, cada
// uma recebendo de kitnets diferentes), então quem decide a conta de
// verdade é a kitnet da receita (ver ContaPagamentoService.resolverParaKitnet),
// não só o locador dela.
// Snapshot do aluguel "de referência" NO MOMENTO da criação -- mesma
// cadeia de resolução que o Relatório de Receitas já usa pro aluguel
// atual (contrato.valorAluguel, senão kitnet.aluguel), só que travado
// nesse instante em vez de recalculado toda vez que o relatório roda
// (ver comentário do campo valorAluguelReferencia no schema.prisma).
const resolverAluguelReferencia = async (dados) => {
  if (dados.contratoId) {
    const contrato = await prisma.contrato.findUnique({
      where: { id: dados.contratoId },
      select: { valorAluguel: true },
    });
    if (contrato?.valorAluguel != null) return contrato.valorAluguel;
  }
  const kitnetId = await kitnetDaReceita(dados);
  if (kitnetId) {
    const kitnet = await prisma.kitnet.findUnique({
      where: { id: kitnetId },
      select: { aluguel: true },
    });
    if (kitnet?.aluguel != null) return kitnet.aluguel;
  }
  return null;
};

const kitnetDaReceita = async (dados) => {
  if (dados.contratoId) {
    const contrato = await prisma.contrato.findUnique({
      where: { id: dados.contratoId },
      select: { kitnetId: true },
    });
    if (contrato?.kitnetId) return contrato.kitnetId;
  }
  if (dados.inquilinoId) {
    const inquilino = await prisma.inquilino.findUnique({
      where: { id: dados.inquilinoId },
      select: { kitnetId: true },
    });
    if (inquilino?.kitnetId) return inquilino.kitnetId;
  }
  return null;
};

// "Nova Receita" e "Nova Cobrança" criam a mesma Receita por baixo,
// mas são telas diferentes -- cada uma com sua própria configuração em
// Campos Obrigatórios ("receita" vs "cobranca"). `origemFormulario` diz
// qual delas validar; não é campo do model, sai do payload antes do
// create/update.
const extrairModulo = (dados) => {
  const modulo = dados.origemFormulario === 'cobranca' ? 'cobranca' : 'receita';
  delete dados.origemFormulario;
  return modulo;
};

const sanitizar = (dados) => {

  if (dados.vencimento !== undefined) dados.vencimento = paraDataOuNull(dados.vencimento);
  if (dados.dataPagamento !== undefined) dados.dataPagamento = paraDataOuNull(dados.dataPagamento);

  if (dados.valor !== undefined) {
    const valor = Number(String(dados.valor).replace(',', '.'));
    if (Number.isNaN(valor)) {
      throw new Error('Valor inválido.');
    }
    dados.valor = valor;
  }

  const paraNumeroOuNull = (v) => {
    if (v === '' || v === null || v === undefined) return null;
    const n = Number(String(v).replace(',', '.'));
    return Number.isNaN(n) ? null : n;
  };

  if (dados.descontoValor !== undefined) dados.descontoValor = paraNumeroOuNull(dados.descontoValor);
  if (dados.descontoDias !== undefined) dados.descontoDias = dados.descontoDias === '' || dados.descontoDias === null ? null : parseInt(dados.descontoDias, 10);
  if (dados.multaValor !== undefined) dados.multaValor = paraNumeroOuNull(dados.multaValor);
  if (dados.jurosValor !== undefined) dados.jurosValor = paraNumeroOuNull(dados.jurosValor);
  if (dados.valorLiquido !== undefined) dados.valorLiquido = paraNumeroOuNull(dados.valorLiquido);
  if (dados.recorrente !== undefined) dados.recorrente = Boolean(dados.recorrente);

  delete dados.id;
  delete dados.createdAt;
  delete dados.updatedAt;
  delete dados.contrato;
  delete dados.inquilino;

  return dados;

};

// contrato.arquivoDados é o PDF/foto do contrato em base64 (pode ter
// vários MB) -- sem excluir isso aqui, toda receita vinculada a um
// contrato arrastava o arquivo inteiro dele junto, só pra listar uma
// cobrança (mesmo bug do GET /contratos, ver contratoService.listar).
const SEM_ARQUIVO_DO_CONTRATO = { omit: { arquivoDados: true } };

// O relógio de corte/fechar porta/desocupação na tela de Receitas
// (RelogioCorte, em FinanceiroReceitas.jsx) mostrava sempre vencimento
// + 72/120/168 horas CORRIDAS, enquanto os jobs que de fato disparam
// cada etapa (verificarAtrasoCorteJob/verificarFecharPortaCorteJob/
// verificarEscalonamentoCorteJob) usam 3/5/7 dias ÚTEIS de verdade
// (diaUtil, pulando fim de semana e feriado) -- então o relógio
// acusava "atrasado" num sábado/domingo ou perto de um feriado, bem
// antes do prazo de verdade vencer (bug relatado pelo usuário em
// 02/12/2026: vencimento num domingo mostrando corte atrasado na
// quarta de manhã, quando o prazo útil só fecha na quinta). Calcula
// aqui, com o MESMO diaUtil dos jobs, e manda pronto pro front -- ele
// só exibe o prazo, nunca mais calcula dia útil sozinho.
const calcularPrazoEscalada = (receita, feriadosSet) => {

  if (!receita.vencimento || receita.categoria !== 'Aluguel') return null;

  const vencimento = new Date(receita.vencimento);

  if (receita.vistoriaPortaId) return diaUtil.adicionarDiasUteis(vencimento, 7, feriadosSet);
  if (receita.vistoriaCorteId) return diaUtil.adicionarDiasUteis(vencimento, 5, feriadosSet);

  return diaUtil.adicionarDiasUteis(vencimento, 3, feriadosSet);

};

const anexarPrazoEscalada = async (receitas) => {

  const lista = Array.isArray(receitas) ? receitas : [receitas];

  const anosComVencimento = lista
    .map((r) => r?.vencimento && new Date(r.vencimento).getFullYear())
    .filter(Boolean);

  const anos = anosComVencimento.length
    ? [...new Set(anosComVencimento.flatMap((ano) => [ano, ano + 1]))]
    : [new Date().getFullYear()];

  const feriadosSet = await diaUtil.obterFeriadosSet(anos);

  const comPrazo = lista.map((receita) => ({
    ...receita,
    prazoEscalada: calcularPrazoEscalada(receita, feriadosSet),
  }));

  return Array.isArray(receitas) ? comPrazo : comPrazo[0];

};

const listar = async (usuario) => {

  const receitas = await prisma.receita.findMany({
    where: filtroReceita(usuario),
    include: {
      contrato: { ...SEM_ARQUIVO_DO_CONTRATO, include: { inquilino: true, kitnet: true, unidade: true } },
      inquilino: { include: { kitnet: { include: { unidade: true } } } }
    },
    orderBy: {
      createdAt: 'desc'
    }
  });

  return anexarPrazoEscalada(receitas);

};

const buscarPorId = async (id, usuario) => {

  const receita = await prisma.receita.findFirst({
    where: { id, ...filtroReceita(usuario) },
    include: {
      contrato: { ...SEM_ARQUIVO_DO_CONTRATO, include: { inquilino: true, kitnet: true, unidade: true } },
      inquilino: { include: { kitnet: { include: { unidade: true } } } }
    }
  });

  return receita ? anexarPrazoEscalada(receita) : receita;

};

// Cada campo-timestamp da Receita que marca um evento do sistema sem
// passar pela Auditoria (webhook de banco e jobs escrevem direto no
// banco, nunca registram auditoria -- ver bbService/efiService/
// asaasService) -- cada um vira uma linha própria no histórico, com
// a hora de verdade de quando aconteceu.
const EVENTOS_DE_CAMPO = [
  {
    campo: 'confirmacaoPagtoEnviadaEm',
    titulo: 'Pagamento confirmado automaticamente pelo banco',
  },
  {
    campo: 'dataCredito',
    titulo: 'Dinheiro creditado na conta',
  },
  {
    campo: 'lembreteEnviadoEm',
    titulo: 'Lembrete de vencimento enviado ao inquilino (WhatsApp)',
  },
  {
    campo: 'avisoVencidoEnviadoEm',
    titulo: 'Aviso de cobrança vencida enviado ao inquilino (WhatsApp)',
  },
  {
    campo: 'alertaNaoEnviadaEm',
    titulo: 'Alerta interno disparado',
    descricao: 'Equipe avisada que essa cobrança passou do prazo esperado sem ter sido enviada ao banco.',
  },
  {
    campo: 'vistoriaCorteAtrasoCriadaEm',
    titulo: 'Vistoria de corte de água/energia criada',
    descricao: 'Cobrança ficou 72h+ vencida sem pagamento.',
  },
];

// O "Mapa da Cobrança" age como escrivão: registra TODO processo que
// já aconteceu com essa cobrança, não só os marcos principais. Junta
// a Auditoria (criação/edições feitas por alguém, com diff de campo)
// com os eventos automáticos que só existem como timestamp solto na
// própria Receita (webhook de banco e jobs nunca passam por
// Auditoria), tudo numa linha do tempo só, em ordem cronológica.
// Escopo do usuário aplicado igual buscarPorId -- restrito a um
// locador não pode ver o mapa de uma receita de fora da sua área.
const historico = async (id, usuario) => {

  const receita = await prisma.receita.findFirst({
    where: { id, ...filtroReceita(usuario) },
  });

  if (!receita) return null;

  const auditorias = await prisma.auditoria.findMany({
    where: { modulo: 'RECEITAS', registroId: id },
    orderBy: { createdAt: 'asc' },
  });

  const logCriacao = auditorias.find((a) => a.acao === 'CRIAR');
  const nasceuPaga = logCriacao?.valorNovo?.status === 'PAGA';

  const eventos = [];

  for (const log of auditorias) {

    if (log.acao === 'CRIAR') {

      eventos.push({
        data: log.createdAt,
        titulo: 'Cobrança criada',
        descricao: nasceuPaga
          ? `Por ${log.usuarioNome || 'Sistema'} -- já nasceu como PAGA, lançamento manual sem passar pelo fluxo de boleto`
            + (log.valorNovo?.dataPagamento ? ` (data de pagamento informada: ${formatarValor(log.valorNovo.dataPagamento, 'data')}).` : '.')
          : `Por ${log.usuarioNome || 'Sistema'}.`,
      });

    } else if (log.acao === 'ATUALIZAR') {

      const alteracoes = diffCampos(log.valorAnterior, log.valorNovo, CAMPOS_RECEITA);

      if (alteracoes) {
        eventos.push({
          data: log.createdAt,
          titulo: `Editada por ${log.usuarioNome || 'Sistema'}`,
          descricao: alteracoes,
        });
      }

    } else if (log.acao === 'EXCLUIR') {

      eventos.push({
        data: log.createdAt,
        titulo: `Excluída por ${log.usuarioNome || 'Sistema'}`,
        descricao: null,
      });

    }

  }

  if (receita.cobrancaEnviadaEm) {
    eventos.push({
      data: receita.cobrancaEnviadaEm,
      titulo: 'Cobrança enviada ao banco',
      descricao: receita.gatewayProvider
        ? `Via ${receita.gatewayProvider}${receita.gatewayReferencia ? ` -- referência ${receita.gatewayReferencia}` : ''}.`
        : null,
    });
  }

  for (const { campo, titulo, descricao } of EVENTOS_DE_CAMPO) {
    if (receita[campo]) {
      eventos.push({ data: receita[campo], titulo, descricao: descricao || null });
    }
  }

  eventos.sort((a, b) => new Date(a.data) - new Date(b.data));

  const logMarcacaoManual = [...auditorias].reverse().find(
    (a) => a.acao === 'ATUALIZAR' && a.valorNovo?.status === 'PAGA' && a.valorAnterior?.status !== 'PAGA'
  );

  const pago = receita.status === 'PAGA' || receita.status === 'PAGO';

  // Webhook/job de banco nunca passa por auditoria quando confirma
  // pagamento sozinho -- só grava confirmacaoPagtoEnviadaEm direto no
  // banco. Então: tem confirmacaoPagtoEnviadaEm = foi automático; não
  // tem, mas está PAGA = foi um humano que marcou (na criação ou numa
  // edição depois).
  const infoPagamentoManual = pago && !receita.confirmacaoPagtoEnviadaEm
    ? (nasceuPaga
      ? { usuarioNome: logCriacao?.usuarioNome || 'Sistema', data: logCriacao?.createdAt }
      : logMarcacaoManual
        ? { usuarioNome: logMarcacaoManual.usuarioNome || 'Sistema', data: logMarcacaoManual.createdAt }
        : null)
    : null;

  const enviadaAoBanco = Boolean(receita.cobrancaEnviadaEm || receita.gatewayReferencia);

  return {
    criadoEm: receita.createdAt,
    criadoPor: logCriacao?.usuarioNome || null,
    nasceuPaga,
    enviadaAoBanco,
    motivoNaoEnviada: enviadaAoBanco
      ? null
      : nasceuPaga
        ? 'Não foi enviada porque essa cobrança foi lançada diretamente como paga, sem passar pelo fluxo de boleto.'
        : receita.status === 'CANCELADA'
          ? 'Cancelada antes de chegar a ser enviada ao banco.'
          : null,
    infoPagamentoManual,
    eventos,
  };

};

// Valor líquido NUNCA vem do front (campo só de exibição lá) -- sempre
// recalculado aqui pela taxa da conta que processa essa receita (do
// locador do contrato/inquilino, ou a conta padrão do sistema -- mesma
// resolução de gatewayPagamentoService.enviarCobranca). Só mexe quando
// "valor" também está sendo definido nesta chamada, pra uma atualização
// parcial (ex.: só marcar como paga) não recalcular por engano.
// `registroExistente` é a Receita já salva, usada como fallback de
// contratoId/inquilinoId/locadorId numa atualização parcial que não
// reenvia esses campos.
async function aplicarValorLiquidoPadrao(dados, registroExistente) {

  if (dados.valor === undefined) return { dados, conta: null };

  const base = { ...registroExistente, ...dados };
  const locadorId = base.locadorId || await locadorDaReceita(base);
  const kitnetId = await kitnetDaReceita(base);
  const conta = await contaPagamentoService.resolverParaKitnet(kitnetId, locadorId);
  const taxa = conta?.taxaBoletoValor || 0;

  dados.valorLiquido = Math.max(0, Math.round((dados.valor - taxa) * 100) / 100);

  return { dados, conta };

}

const criar = async (dados, autor) => {

  const modulo = extrairModulo(dados);

  dados = sanitizar(dados);

  const resolvido = await aplicarValorLiquidoPadrao(dados);
  dados = resolvido.dados;
  const contaDaReceita = resolvido.conta;

  if (dados.valorAluguelReferencia === undefined) {
    dados.valorAluguelReferencia = await resolverAluguelReferencia(dados);
  }

  await campoObrigatorioService.validar(modulo, dados);

  if (await existeAluguelDuplicado(dados)) {
    throw new Error('Já existe uma cobrança de Aluguel para esse inquilino/pagador nesse mês.');
  }

  // Escolha explícita no formulário (ex.: cobrança avulsa em Nova
  // Cobrança, sem contrato/inquilino pra inferir sozinho) tem
  // prioridade e nunca é sobrescrita. Sem isso: usuário restrito a um
  // locador -- a receita é sempre dele; senão, deriva do contrato ou
  // do inquilino.
  if (!dados.locadorId) {
    if (autor?.locadorId) {
      dados.locadorId = autor.locadorId;
    } else {
      dados.locadorId = await locadorDaReceita(dados);
    }
  }

  if (dados.multaValor === undefined || dados.jurosValor === undefined) {
    const padrao = multaJurosPadrao(contaDaReceita);
    if (dados.multaValor === undefined) dados.multaValor = padrao.multaValor;
    if (dados.jurosValor === undefined) dados.jurosValor = padrao.jurosValor;
  }

  const receita = await prisma.receita.create({
    data: dados
  });

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "RECEITAS",
    registroId: receita.id,
    acao: "CRIAR",
    valorAnterior: null,
    valorNovo: receita
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "RECEITAS",
    acao: "CRIAR",
    descricao: `Receita "${receita.descricao || receita.id}" criada por ${autor?.nome || "Sistema"}.`
  });

  emitirAtualizacao("receita");

  return receita;

};

const atualizar = async (id, dados, autor) => {

  // Não são campos do model -- o middleware (exigirConfirmacaoEdicaoValor)
  // já validou os dois antes de chegar aqui (permissão + motivo + senha).
  // Só sobra usar o motivo pra montar a notificação abaixo; nunca vão
  // pro prisma.receita.update.
  const motivoEdicaoValor = dados.motivoEdicaoValor;
  delete dados.motivoEdicaoValor;
  delete dados.senhaConfirmacao;

  const modulo = extrairModulo(dados);

  dados = sanitizar(dados);

  const anterior = await prisma.receita.findUnique({
    where: { id }
  });

  ({ dados } = await aplicarValorLiquidoPadrao(dados, anterior));

  // Mudou o vencimento sem dizer o status explicitamente (ex.: só
  // corrigindo uma data errada)? Recalcula sozinho se ainda deveria
  // estar Atrasada ou não, com o mesmo critério do job diário
  // (verificarVencimentosJob -- "atrasada" só a partir do dia
  // SEGUINTE ao vencimento). Sem isso, adiar o vencimento pra uma
  // data futura deixava a receita presa em "Atrasada" até o próximo
  // lote das 8h (nunca volta sozinho pra trás) -- bug relatado em
  // 11/11/2026. "dados.status === anterior?.status" cobre o
  // formulário de Editar, que sempre manda o status atual de volta
  // junto (reenviar o mesmo valor não conta como "escolher" um status
  // novo) -- só não mexe se o pedido realmente estiver MUDANDO o
  // status pra outra coisa de propósito. Nunca mexe se já estiver
  // PAGA/CANCELADA.
  if (
    dados.vencimento !== undefined &&
    (dados.status === undefined || dados.status === anterior?.status) &&
    (anterior?.status === "PENDENTE" || anterior?.status === "ATRASADA")
  ) {

    // sanitizar() (acima) já converteu dados.vencimento pra Date|null.
    if (dados.vencimento) {

      const inicioDeHoje = new Date();
      inicioDeHoje.setHours(0, 0, 0, 0);

      dados.status = dados.vencimento < inicioDeHoje ? "ATRASADA" : "PENDENTE";

    }

  }

  // Defesa extra: se esse caminho genérico chegar a cancelar uma
  // receita (hoje só os webhooks/encerramento de contrato cancelam
  // direto, sem passar por aqui), registra quando de verdade -- nunca
  // usa updatedAt como aproximação (muda com qualquer edição depois,
  // mostrando uma data de cancelamento errada -- bug relatado em
  // 26/11/2026).
  if (dados.status === "CANCELADA" && anterior?.status !== "CANCELADA") {
    dados.canceladaEm = new Date();
    dados.canceladaPor = autor?.nome || "Sistema";
  }

  // Receita já enviada ao banco e o vencimento realmente mudou? O
  // boleto registrado na Asaas precisa saber do novo vencimento,
  // senão ela continua cobrando (e marcando como vencida) pela data
  // antiga -- ver sincronizarVencimentoNaAsaas (best-effort, nunca
  // trava a edição). BB ainda não tem esse caminho implementado.
  if (
    dados.vencimento !== undefined &&
    anterior?.gatewayReferencia &&
    anterior.gatewayProvider === "ASAAS" &&
    anterior.status !== "PAGA" &&
    anterior.status !== "CANCELADA" &&
    String(dados.vencimento) !== String(anterior.vencimento)
  ) {

    const contaPagamento = anterior.contaPagamentoId
      ? await prisma.contaPagamento.findUnique({ where: { id: anterior.contaPagamentoId } })
      : null;

    asaasService
      .sincronizarVencimentoNaAsaas({ ...anterior, contaPagamento }, dados.vencimento)
      .catch((erro) => console.error('[asaasService] Falha ao sincronizar vencimento:', erro.message));

  }

  // Atualização parcial (ex.: só marcar como paga) não pode reprovar
  // por "faltar" um campo que já está preenchido desde a criação.
  await campoObrigatorioService.validar(modulo, { ...anterior, ...dados });

  const receita = await prisma.receita.update({
    where: { id },
    data: dados
  });

  // Reação na hora (não espera o lote de hora em hora) quando a edição
  // tira a cobrança do risco de corte -- marcar paga, cancelar, ou
  // corrigir o vencimento pro futuro (ver corteVistoriaService.js).
  // Nunca deve travar a edição em si.
  corteVistoriaService
    .resolverSeNaoCabeMais(receita.id)
    .catch((erro) => console.error('[corteVistoria] Falha ao resolver vistoria de corte:', erro.message));

  const alteracoes = diffCampos(anterior, receita, CAMPOS_RECEITA);

  // Alerta pra equipe inteira (não só log de auditoria, que ninguém
  // olha no dia a dia) -- editar uma cobrança já lançada é sensível o
  // bastante pra todo mundo saber na hora que aconteceu. Só dispara
  // quando passou pela trava de motivo+senha (exigirConfirmacaoEdicaoValor
  // -- middleware só deixa passar `motivoEdicaoValor` quando veio do
  // formulário de Editar de verdade) e realmente mudou alguma coisa.
  if (motivoEdicaoValor !== undefined && alteracoes) {

    notificacaoService.criar({
      origem: 'SISTEMA',
      titulo: 'EDIÇÃO DE COBRANÇA',
      mensagem: `${autor?.nome || 'Alguém'} editou "${receita.descricao}" (motivo: ${motivoEdicaoValor}): ${alteracoes}.`,
      link: '/financeiro',
      locadorId: await locadorIdDaReceita(receita.id),
    }).catch((erro) => console.error('[notificacao] Falha ao avisar edição de cobrança:', erro.message));

  }

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "RECEITAS",
    registroId: receita.id,
    acao: "ATUALIZAR",
    valorAnterior: anterior,
    valorNovo: receita
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "RECEITAS",
    acao: "ATUALIZAR",
    descricao: `Receita "${receita.descricao || receita.id}" atualizada por ${autor?.nome || "Sistema"}${alteracoes ? `: ${alteracoes}` : ""}.`
  });

  emitirAtualizacao("receita");

  return receita;

};

const remover = async (id, autor, motivoExclusao) => {

  const receita = await prisma.receita.findUnique({
    where: { id }
  });

  if (!receita) {
    throw new Error("Receita não encontrada.");
  }

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "RECEITAS",
    registroId: receita.id,
    acao: "EXCLUIR",
    valorAnterior: receita,
    valorNovo: null
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "RECEITAS",
    acao: "EXCLUIR",
    descricao: `Receita "${receita.descricao || receita.id}" excluída por ${autor?.nome || "Sistema"}${motivoExclusao ? ` (motivo: ${motivoExclusao})` : ""}.`
  });

  // Mesmo alerta pra equipe inteira que a mudança de valor já dispara
  // (ver atualizar() acima) -- excluir um boleto de vez é ainda mais
  // definitivo, ninguém pode descobrir isso só olhando o log de
  // auditoria, que não é o que o time olha no dia a dia.
  notificacaoService.criar({
    origem: 'SISTEMA',
    titulo: 'EXCLUSÃO DE BOLETO',
    mensagem: `${autor?.nome || 'Alguém'} excluiu "${receita.descricao}" (R$ ${Number(receita.valor).toFixed(2)})${motivoExclusao ? ` -- motivo: ${motivoExclusao}` : ""}.`,
    link: '/financeiro',
    locadorId: await locadorIdDaReceita(receita.id),
  }).catch((erro) => console.error('[notificacao] Falha ao avisar exclusão de boleto:', erro.message));

  // A receita está deixando de existir -- a vistoria de corte que ela
  // gerou (se tiver) nunca pode ficar órfã e aberta pra sempre.
  await corteVistoriaService
    .cancelarVinculada(receita.id)
    .catch((erro) => console.error('[corteVistoria] Falha ao cancelar vistoria vinculada:', erro.message));

  // Se essa cobrança já tinha sido enviada a um banco de verdade,
  // cancela ela lá também -- antes, excluir aqui dentro nunca mexia no
  // banco, e o boleto continuava válido e pagável mesmo já "excluído"
  // no VIME (bug relatado em 16/11/2026: vários boletos reais do BB/EFI
  // ficaram órfãos assim). Nunca trava a exclusão em si -- ela já
  // aconteceu de qualquer forma; isso só informa se deu certo lá fora.
  const cancelamentoBanco = await gatewayPagamentoService.cancelarNoBanco(receita);

  const removida = await prisma.receita.delete({
    where: { id }
  });

  emitirAtualizacao("receita");

  return { ...removida, cancelamentoBanco };

};

// Classificação final de uma receita que virou inadimplência de
// verdade -- botão "Inadimplência" nos 3 pontinhos do Financeiro (ver
// permissaoMiddleware.exigirConfirmacaoInadimplencia, que já validou
// motivo+observação+senha antes de chegar aqui). Não mexe em status
// (continua ATRASADA por baixo, de propósito -- ver schema.prisma),
// só registra a classificação; FinanceiroReceitas.jsx filtra pra sumir
// da lista normal assim que isso é preenchido, e /inadimplentes passa
// a listar.
const classificarInadimplencia = async (id, { motivoInadimplencia, observacaoInadimplencia }, autor) => {

  const receita = await prisma.receita.findUnique({ where: { id } });

  if (!receita) {
    throw new Error("Receita não encontrada.");
  }

  if (receita.classificacaoInadimplencia) {
    throw new Error("Essa receita já foi classificada.");
  }

  const atualizada = await prisma.receita.update({
    where: { id },
    data: {
      classificacaoInadimplencia: motivoInadimplencia,
      observacaoInadimplencia,
      classificadaInadimplenciaEm: new Date(),
      classificadaInadimplenciaPor: autor?.nome || "Sistema",
    },
  });

  // Sem isso, a vistoria de "realizar corte"/"esvaziar kitnet" ainda
  // aberta continuava pedindo ação do zelador sobre um caso que já foi
  // encerrado administrativamente -- resolverSeNaoCabeMais não serve
  // aqui porque o status por baixo continua ATRASADA de propósito (ver
  // schema.prisma), então aindaEmRisco() nunca deixaria cancelar.
  try {
    await corteVistoriaService.cancelarVinculadaPorInadimplencia(id);
  } catch (erro) {
    console.error('[vistoria-corte] Falha ao cancelar vistoria vinculada na classificação de inadimplência:', erro.message);
  }

  // Classificar como inadimplência não tira o boleto de circulação lá
  // fora -- sem isso, a cobrança continuava válida e pagável no banco
  // mesmo já encerrada aqui dentro (mesmo motivo de receitaService.remover
  // cancelar no banco antes de excluir -- bug relatado em 16/11/2026,
  // pedido do usuário em 23/11/2026 pra também valer aqui). Só tenta se
  // tinha sido enviada de verdade (cancelarNoBanco já confere isso);
  // nunca trava a classificação em si, que já aconteceu de qualquer jeito.
  const cancelamentoBanco = await gatewayPagamentoService.cancelarNoBanco(receita);

  if (cancelamentoBanco.tentou && !cancelamentoBanco.success) {
    console.error(`[gateway] Receita ${receita.id} classificada como inadimplência, mas o cancelamento no banco falhou:`, cancelamentoBanco.mensagem);
  }

  const MOTIVO_ROTULO = {
    ABANDONO: "Abandono",
    INADIMPLENCIA: "Inadimplência",
    QUEBRA_DO_INQUILINO: "Quebra de Contrato",
    // Classificação automática (ver contratoService.encerrar e
    // verificarContratosJob) pra quando o contrato acabou no fim
    // natural do prazo -- não é abandono/inadimplência/quebra, só uma
    // cobrança que já tinha vencido antes do inquilino sair e ninguém
    // decidiu o que fazer com ela ainda.
    CONTRATO_ENCERRADO: "Contrato Encerrado",
  };

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "RECEITAS",
    registroId: receita.id,
    acao: "ATUALIZAR",
    valorAnterior: receita,
    valorNovo: atualizada,
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "RECEITAS",
    acao: "ATUALIZAR",
    descricao: `Receita "${receita.descricao || receita.id}" classificada como ${MOTIVO_ROTULO[motivoInadimplencia] || motivoInadimplencia} por ${autor?.nome || "Sistema"}.${cancelamentoBanco.tentou ? (cancelamentoBanco.success ? ' Cobrança cancelada no banco.' : ` Cancelamento no banco falhou: ${cancelamentoBanco.mensagem}`) : ''}`,
  });

  notificacaoService.criar({
    origem: 'SISTEMA',
    titulo: 'INADIMPLÊNCIA REGISTRADA',
    mensagem: `${autor?.nome || 'Alguém'} classificou "${receita.descricao}" (R$ ${Number(receita.valor).toFixed(2)}) como ${MOTIVO_ROTULO[motivoInadimplencia] || motivoInadimplencia}.`,
    link: '/financeiro/inadimplentes',
    locadorId: await locadorIdDaReceita(receita.id),
  }).catch((erro) => console.error('[notificacao] Falha ao avisar classificação de inadimplência:', erro.message));

  emitirAtualizacao("receita");

  return { ...atualizada, cancelamentoBanco };

};

// "Negativada agora" -- enviada ao Serasa e nunca mais retirada desde
// então. removidaSerasaEm fica sempre depois do enviadaSerasaEm mais
// recente (enviarSerasa limpa esse campo a cada novo envio), então só
// comparar os dois já diz se está ativa.
const estaNegativadaSerasa = (receita) =>
  !!receita.enviadaSerasaEm && !receita.removidaSerasaEm;

// Negativação no Serasa (botão "Enviar ao Serasa" nos 3 pontinhos do
// Financeiro) -- pedido do usuário em 03/12/2026. Ainda sem contrato/
// API real com a Serasa: isso só registra a decisão (motivo, quem e
// quando confirmou), no mesmo formato que a integração de verdade vai
// usar assim que o contrato existir. Nunca mexe no status da receita
// nem no boleto -- é só uma anotação à parte, igual
// classificarInadimplencia.
const enviarSerasa = async (id, { motivoSerasa, taxaServicoSerasa }, autor) => {

  const receita = await prisma.receita.findUnique({ where: { id } });

  if (!receita) {
    throw new Error("Receita não encontrada.");
  }

  if (estaNegativadaSerasa(receita)) {
    throw new Error("Essa cobrança já foi enviada ao Serasa.");
  }

  const atualizada = await prisma.receita.update({
    where: { id },
    data: {
      enviadaSerasaEm: new Date(),
      enviadaSerasaPor: autor?.nome || "Sistema",
      motivoSerasa,
      taxaServicoSerasa,
      removidaSerasaEm: null,
      removidaSerasaPor: null,
    },
  });

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "RECEITAS",
    registroId: receita.id,
    acao: "ATUALIZAR",
    valorAnterior: receita,
    valorNovo: atualizada,
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "RECEITAS",
    acao: "ATUALIZAR",
    descricao: `Receita "${receita.descricao || receita.id}" enviada ao Serasa por ${autor?.nome || "Sistema"} -- motivo: ${motivoSerasa} -- taxa do serviço: R$ ${Number(taxaServicoSerasa || 0).toFixed(2)}.`,
  });

  const inquilino = receita.inquilinoId
    ? await prisma.inquilino.findUnique({ where: { id: receita.inquilinoId } })
    : null;
  const nomePagador = receita.pagadorNome || inquilino?.nome;

  notificacaoService.criar({
    origem: 'SISTEMA',
    titulo: 'NEGATIVAÇÃO NO SERASA',
    mensagem: `${autor?.nome || 'Alguém'} marcou "${receita.descricao}" (R$ ${Number(receita.valor).toFixed(2)})${nomePagador ? ` de ${nomePagador}` : ""} para negativação no Serasa -- motivo: ${motivoSerasa}.`,
    link: '/financeiro',
    locadorId: await locadorIdDaReceita(receita.id),
  }).catch((erro) => console.error('[notificacao] Falha ao avisar envio ao Serasa:', erro.message));

  emitirAtualizacao("receita");

  return atualizada;

};

// Desfazer a negativação (ex.: inquilino pagou) -- nunca exige senha,
// mesmo critério de "ligar disjuntor" não exigir (reverter um dano já
// feito é sempre seguro). Mantém o histórico do envio original
// (enviadaSerasaEm/Por/motivoSerasa) intacto, só marca quando/quem
// retirou.
const removerSerasa = async (id, autor) => {

  const receita = await prisma.receita.findUnique({ where: { id } });

  if (!receita) {
    throw new Error("Receita não encontrada.");
  }

  if (!estaNegativadaSerasa(receita)) {
    throw new Error("Essa cobrança não está negativada no Serasa.");
  }

  const atualizada = await prisma.receita.update({
    where: { id },
    data: {
      removidaSerasaEm: new Date(),
      removidaSerasaPor: autor?.nome || "Sistema",
    },
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "RECEITAS",
    acao: "ATUALIZAR",
    descricao: `Receita "${receita.descricao || receita.id}" removida do Serasa por ${autor?.nome || "Sistema"}.`,
  });

  emitirAtualizacao("receita");

  return atualizada;

};

// Pro front mostrar a conta/taxa que vai valer ANTES de salvar --
// mesma resolução usada de verdade na criação (locadorDaReceita +
// contaPagamentoService), só que sem gravar nada.
const previsaoTaxaBoleto = async ({ inquilinoId, contratoId }) => {

  const locadorId = await locadorDaReceita({ inquilinoId, contratoId });
  const kitnetId = await kitnetDaReceita({ inquilinoId, contratoId });
  const conta = await contaPagamentoService.resolverParaKitnet(kitnetId, locadorId);

  return {
    contaNome: conta?.nome || null,
    taxaBoletoValor: conta?.taxaBoletoValor || 0,
  };

};

module.exports = {
  listar,
  buscarPorId,
  historico,
  criar,
  atualizar,
  remover,
  classificarInadimplencia,
  enviarSerasa,
  removerSerasa,
  estaNegativadaSerasa,
  previsaoTaxaBoleto,
  kitnetDaReceita,
  multaJurosPadrao,
  existeAluguelDuplicado
};