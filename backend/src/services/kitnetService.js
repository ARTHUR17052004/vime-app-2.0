const prisma = require('../config/prisma');
const campoObrigatorioService = require('./campoObrigatorioService');
const { filtroKitnet } = require('../utils/escopoLocador');
const { gerarVistoriaDeEntrega } = require('../utils/kitnetOcupacao');
const notificacaoService = require('./notificacaoService');
const { emitirAtualizacao } = require('../socket');
const auditoriaService = require('./auditoriaService');
const logService = require('./logService');

// Kitnet -> Contrato -> Receita: fonte única de verdade pro valor do
// aluguel passa a ser a Kitnet (pedido do usuário em 01/12/2026).
// Editar o aluguel da kitnet propaga pro Contrato ATIVO dela e pra
// Receita de Aluguel ainda Pendente, nunca enviada a nenhum banco
// (gatewayReferencia vazio) -- a MESMA definição que
// dispararReceitasBancoJob.js usa pra "nunca foi enviada a nenhum
// banco", exceto que Atrasada fica de fora por pedido explícito do
// usuário em 01/12/2026: uma cobrança que já venceu (Atrasada) não
// deve ter o valor alterado por tabela, só manualmente (editando a
// receita em si). Receita já enviada ao banco também NUNCA muda por
// aqui -- já virou cobrança de verdade lá fora, mudar o valor só
// localmente ficaria divergente do que foi emitido. Chamado tanto da
// edição direta da kitnet (atualizar, abaixo) quanto da sincronização
// em massa vinda da Residência (unidadeService.sincronizarKitnets),
// pra nunca haver um caminho que muda o aluguel da kitnet sem levar
// isso adiante.
const propagarAluguelParaContratoEReceitas = async (kitnetId, novoAluguel) => {

  const contrato = await prisma.contrato.findFirst({
    where: { kitnetId, status: 'ATIVO' },
  });

  if (!contrato) return { contratoAtualizado: false, receitasAtualizadas: 0 };

  const valor = Number(novoAluguel) || 0;

  await prisma.contrato.update({
    where: { id: contrato.id },
    data: { valorAluguel: valor },
  });

  const resultado = await prisma.receita.updateMany({
    where: {
      categoria: 'Aluguel',
      status: 'PENDENTE',
      gatewayReferencia: null,
      OR: [
        { contratoId: contrato.id },
        { inquilinoId: contrato.inquilinoId },
      ],
    },
    // valorAluguelReferencia junto com valor: essas receitas ainda não
    // foram pro banco, então não tem excedente embutido pra preservar
    // -- o novo aluguel É o valor inteiro, os dois ficam iguais (ver
    // comentário do campo no schema.prisma pro porquê de existir).
    data: { valor, valorAluguelReferencia: valor },
  });

  console.log(
    `[kitnetService] Aluguel da kitnet ${kitnetId} propagado -- contrato ${contrato.id} -> R$ ${valor}, ${resultado.count} receita(s) aguardando banco atualizada(s).`
  );

  emitirAtualizacao('contrato');
  if (resultado.count > 0) emitirAtualizacao('receita');

  return { contratoAtualizado: true, receitasAtualizadas: resultado.count };

};

const listar = (usuario) => {
  return prisma.kitnet.findMany({
    where: filtroKitnet(usuario),
    include: {
      unidade: true,
      // Pro "Detalhes da Kitnet" mostrar inquilino/CPF/contrato quando
      // ocupada (ver kitnets/[id]/page.js) -- inquilino pela relação
      // direta (sempre existe quando ocupada, mesmo sem Contrato digital
      // ainda gerado) e o contrato "ATIVO" mais recente só pra data.
      inquilinos: {
        where: { ativo: true },
        orderBy: { createdAt: 'desc' },
      },
      // select (não o contrato inteiro) -- Contrato guarda o PDF/foto
      // anexado em base64 em arquivoDados, e isso sozinho já deixava a
      // resposta de /kitnets gigante o bastante pra derrubar a conexão
      // (erro "Server has closed the connection" em toda a lista).
      contratos: {
        where: { status: 'ATIVO' },
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: { id: true, dataFim: true },
      },
      // Selo "Vistoria realizada/em aberto/em atraso" ao lado da
      // Vacância na lista (pedido do usuário em 16/12/2026) -- a mais
      // recente NÃO CANCELADA é sempre a que importa pra essa
      // vacância (Realizada ou ainda aberta); sem excluir CANCELADA
      // aqui, uma duplicata cancelada (sobra do bug corrigido em
      // kitnetOcupacao.js -- fica no histórico de propósito) aparecia
      // por cima da Realizada de verdade só por ser mais recente.
      vistorias: {
        where: { categoria: 'Entrega de kitnet vazia', status: { not: 'CANCELADA' } },
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: { id: true, status: true, dataProxima: true },
      },
    },
    orderBy: {
      createdAt: 'desc'
    }
  }).then((kitnets) =>
    kitnets.map(({ vistorias, ...kitnet }) => ({
      ...kitnet,
      vistoriaEntrega: vistorias[0] || null,
    }))
  );
};

const buscarPorId = (id) => {
  return prisma.kitnet.findUnique({
    where: { id },
    include: {
      unidade: true
    }
  });
};

// Dois números iguais na mesma residência é a raiz do problema que
// gerou duas "kitnet 15" (e nenhuma 14) na ARA -- sem essa checagem o
// formulário deixava salvar um número repetido sem avisar nada.
const validarNumeroUnico = async (unidadeId, numero, { ignorarId } = {}) => {

  const duplicada = await prisma.kitnet.findFirst({
    where: {
      unidadeId,
      numero: String(numero),
      ...(ignorarId ? { id: { not: ignorarId } } : {}),
    },
  });

  if (duplicada) {
    throw new Error(`Já existe uma kitnet número ${numero} nessa residência.`);
  }

};

const criar = async (dados, usuario) => {

  await campoObrigatorioService.validar('kitnet', dados);

  const unidade = await prisma.unidade.findUnique({
    where: { id: dados.unidadeId }
  });

  if (!unidade) {
    throw new Error('Residência não encontrada.');
  }

  if (usuario?.locadorId && unidade.locadorId !== usuario.locadorId) {
    throw new Error('Residência não encontrada.');
  }

  if (dados.numero !== undefined && dados.numero !== null && dados.numero !== '') {
    await validarNumeroUnico(dados.unidadeId, dados.numero);
  }

  // unidade.kitnets é o limite cadastrado pra essa residência -- sem
  // limite definido (null/0), não há teto a aplicar aqui.
  if (unidade.kitnets) {

    const existentes = await prisma.kitnet.count({
      where: { unidadeId: dados.unidadeId }
    });

    if (existentes >= unidade.kitnets) {
      throw new Error(
        `Não é possível criar uma kitnet fora do limite da residência: "${unidade.nome}" já tem ${existentes} de ${unidade.kitnets} kitnet(s) cadastradas. Para adicionar mais, aumente a "Quantidade de Kitnets" em Residências.`
      );
    }

  }

  const kitnet = await prisma.kitnet.create({
    // Criada manualmente aqui (fora do lote automático da Residência)
    // -- o valor já veio escolhido pelo usuário, então não deixa a
    // edição da Residência sobrescrever depois.
    data: { ...dados, aluguelManual: true }
  });

  await auditoriaService.registrar({
    usuarioId: usuario?.id || null,
    usuarioNome: usuario?.nome || "Sistema",
    modulo: "KITNETS",
    registroId: kitnet.id,
    acao: "CRIAR",
    valorAnterior: null,
    valorNovo: kitnet
  });

  await logService.registrar({
    usuarioId: usuario?.id || null,
    usuarioNome: usuario?.nome || "Sistema",
    modulo: "KITNETS",
    acao: "CRIAR",
    descricao: `Kitnet "${kitnet.numero}" cadastrada por ${usuario?.nome || "Sistema"}.`
  });

  // Já nasce vazia (status padrão é DISPONIVEL) -- mesmo gatilho de
  // vistoria automática das que ficaram vazias depois de ocupadas.
  if (kitnet.status === 'DISPONIVEL') {
    gerarVistoriaDeEntrega(kitnet.id);
  }

  return kitnet;

};

const atualizar = async (id, dados, autor = null) => {

  // Só pergunta/gera quando a kitnet está de fato esvaziando aqui
  // (status virando DISPONIVEL) -- ver mais abaixo. Default true pra
  // não quebrar nenhuma chamada antiga que não manda esse campo.
  const gerarVistoriaEntrega = dados.gerarVistoriaEntrega !== false;
  delete dados.gerarVistoriaEntrega;

  const atual = await prisma.kitnet.findUnique({ where: { id } });

  // Atualização parcial (ex.: só o status) não pode reprovar por
  // "faltar" um campo que já está preenchido desde a criação -- valida
  // o resultado final (atual + alterações), não só o pedaço enviado.
  await campoObrigatorioService.validar('kitnet', { ...atual, ...dados });

  if (
    dados.numero !== undefined &&
    dados.numero !== null &&
    dados.numero !== '' &&
    String(dados.numero) !== String(atual?.numero)
  ) {
    await validarNumeroUnico(atual.unidadeId, dados.numero, { ignorarId: id });
  }

  // Só marca como "editada manualmente" se o aluguel realmente mudou --
  // assim um salvar sem mexer nesse campo não trava a sincronização
  // automática vinda da Residência.
  const aluguelMudou =
    atual &&
    dados.aluguel !== undefined &&
    Number(dados.aluguel) !== atual.aluguel;

  if (aluguelMudou) {
    dados.aluguelManual = true;
  }

  // "ocupada" e "status" representam a mesma coisa, mas quando o
  // status é trocado direto aqui (fora do fluxo de contrato/inquilino),
  // só ele era atualizado -- "ocupada" ficava para trás. Mantém os dois
  // batendo sempre que o status muda nessa tela.
  if (dados.status !== undefined) {
    dados.ocupada = dados.status === 'OCUPADA';
  }

  const resultado = await prisma.kitnet.update({
    where: { id },
    data: dados
  });

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "KITNETS",
    registroId: resultado.id,
    acao: "ATUALIZAR",
    valorAnterior: atual,
    valorNovo: resultado
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "KITNETS",
    acao: "ATUALIZAR",
    descricao: `Kitnet "${resultado.numero}" atualizada por ${autor?.nome || "Sistema"}.`
  });

  if (aluguelMudou) {
    await propagarAluguelParaContratoEReceitas(id, resultado.aluguel);
  }

  // Ficou vazia agora mesmo (editada direto nesta tela, não por um
  // contrato/inquilino) -- mesmo gatilho de vistoria automática, mas só
  // se o usuário confirmou no popup "Enviar vistoria de entrega?" (ver
  // KitnetForm.jsx) -- evita vistoria órfã quando a kitnet já tem
  // locação marcada pro mesmo dia.
  if (dados.status === 'DISPONIVEL' && atual?.status !== 'DISPONIVEL' && gerarVistoriaEntrega) {
    gerarVistoriaDeEntrega(id);
  }

  return resultado;
};

// Excluir a kitnet derruba (cascade no banco) o(s) contrato(s) e o(s)
// inquilino(s) dela junto, sem passar por contratoService.remover()
// nem inquilinoService.remover() -- que têm suas próprias travas
// (cancelar envelope Clicksign, bloquear se tiver receita vinculada).
// A trava de senha da rota (exigirConfirmacaoTerminoAntecipado) só
// pega contrato com dataFim ainda no futuro; um contrato sem dataFim,
// ou já vencido mas ainda não encerrado pelo job, passava direto sem
// pedir nada e apagava um inquilino de verdade morando lá (bug
// relatado em 23/11/2026). Bloqueia aqui, incondicional -- pra excluir
// a kitnet tem que encerrar/excluir o contrato e o inquilino primeiro,
// pelos fluxos certos.
const remover = async (id, autor = null) => {

  const contratoAberto = await prisma.contrato.findFirst({
    where: { kitnetId: id, status: { in: ['ATIVO', 'PENDENTE'] } },
    select: { id: true },
  });

  if (contratoAberto) {
    const erro = new Error(
      'PROIBIDO: essa kitnet tem um contrato ativo ou pendente -- encerre (ou exclua) o contrato antes de excluir a kitnet.'
    );
    erro.status = 400;
    throw erro;
  }

  const inquilinoComReceita = await prisma.inquilino.findFirst({
    where: { kitnetId: id, receitas: { some: {} } },
    select: { id: true, nome: true },
  });

  if (inquilinoComReceita) {
    const erro = new Error(
      `PROIBIDO: essa kitnet tem um inquilino (${inquilinoComReceita.nome}) com cobrança vinculada -- resolva ou exclua o inquilino antes de excluir a kitnet.`
    );
    erro.status = 400;
    throw erro;
  }

  const vistorias = await prisma.vistoria.findMany({
    where: { kitnetId: id },
    select: { id: true },
  });

  const alvo = await prisma.kitnet.findUnique({ where: { id } });

  const removido = await prisma.kitnet.delete({
    where: { id }
  });

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "KITNETS",
    registroId: id,
    acao: "EXCLUIR",
    valorAnterior: alvo,
    valorNovo: null
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "KITNETS",
    acao: "EXCLUIR",
    descricao: `Kitnet "${alvo?.numero || id}" excluída por ${autor?.nome || "Sistema"}.`
  });

  await Promise.all(
    vistorias.map((v) => notificacaoService.removerPorLink(`/vistorias/${v.id}`))
  );

  return removido;

};

// Reajuste em massa (pedido do usuário em 10/12/2026, botão restrito ao
// Administrador) -- reaproveita atualizar() pra cada kitnet, uma por
// uma, pra ganhar de graça toda a lógica que já existe lá (auditoria,
// log, propagação do novo valor pro contrato ATIVO e pras receitas
// pendentes ainda não enviadas ao banco -- ver
// propagarAluguelParaContratoEReceitas acima) sem duplicar nada disso.
const reajustarEmMassa = async ({ kitnetIds, tipo, valor }, autor = null) => {

  if (!Array.isArray(kitnetIds) || kitnetIds.length === 0) {
    throw new Error('Selecione ao menos uma kitnet.');
  }

  const numero = Number(valor);

  if (!Number.isFinite(numero) || (tipo === 'percentual' ? numero === 0 : numero <= 0)) {
    throw new Error('Informe um valor válido para o reajuste.');
  }

  const kitnets = await prisma.kitnet.findMany({ where: { id: { in: kitnetIds } } });

  let atualizadas = 0;

  for (const kitnet of kitnets) {

    const novoAluguel = tipo === 'percentual'
      ? Math.round(kitnet.aluguel * (1 + numero / 100) * 100) / 100
      : numero;

    if (novoAluguel === kitnet.aluguel || novoAluguel <= 0) continue;

    await atualizar(kitnet.id, { aluguel: novoAluguel }, autor);
    atualizadas += 1;

  }

  const descricaoValor = tipo === 'percentual' ? `${numero > 0 ? '+' : ''}${numero}%` : `R$ ${numero}`;

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "KITNETS",
    acao: "REAJUSTE_EM_MASSA",
    descricao: `Reajuste em massa (${descricaoValor}) aplicado em ${atualizadas} de ${kitnets.length} kitnet(s) selecionada(s) por ${autor?.nome || "Sistema"}.`
  });

  return { atualizadas, total: kitnets.length };

};

module.exports = {
  listar,
  buscarPorId,
  criar,
  atualizar,
  remover,
  propagarAluguelParaContratoEReceitas,
  reajustarEmMassa,
};