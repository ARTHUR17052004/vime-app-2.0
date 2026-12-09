const prisma = require('../config/prisma');
const campoObrigatorioService = require('./campoObrigatorioService');
const { validarCep } = require('../utils/validadores');
const { filtroUnidade } = require('../utils/escopoLocador');
const { gerarVistoriaDeEntrega } = require('../utils/kitnetOcupacao');
const notificacaoService = require('./notificacaoService');
const kitnetService = require('./kitnetService');
const auditoriaService = require('./auditoriaService');
const logService = require('./logService');

const sanitizar = (dados) => {

  if (dados.cep && !validarCep(dados.cep)) {
    throw new Error('CEP inválido.');
  }

  if (dados.uf) {
    const ufLimpa = String(dados.uf).trim().toUpperCase();

    if (!/^[A-Z]{2}$/.test(ufLimpa)) {
      throw new Error('UF inválida: use a sigla de 2 letras (ex.: SP, GO).');
    }

    dados.uf = ufLimpa;
  }

  if (dados.kitnets !== undefined && dados.kitnets !== "") {

    const kitnets = parseInt(dados.kitnets, 10);

    if (!Number.isInteger(kitnets) || kitnets < 1) {
      throw new Error('Quantidade de Kitnets deve ser um número inteiro de pelo menos 1.');
    }

    dados.kitnets = kitnets;

  }

  if (dados.aluguel !== undefined && dados.aluguel !== "") {

    const aluguel = Number(dados.aluguel);

    if (!Number.isFinite(aluguel) || aluguel <= 0) {
      throw new Error('Valor do Aluguel deve ser um número maior que zero.');
    }

    dados.aluguel = aluguel;

  } else {
    dados.aluguel = null;
  }

  // Select sem locador escolhido manda "" -- isso não é null nem um id
  // válido, então a Prisma tenta usar "" como foreign key e quebra com
  // "Foreign key constraint violated".
  if (dados.locadorId === "") {
    dados.locadorId = null;
  }

  if (dados.dataInicioCobranca !== undefined) {
    dados.dataInicioCobranca = dados.dataInicioCobranca
      ? new Date(dados.dataInicioCobranca)
      : null;
  }

  // Rede de Energia -- custo real por kWh excedente dessa residência
  // (pedido do usuário em 03/12/2026). Em branco = null, cai no padrão
  // do sistema (Configuracao.precoKwhExcedente) na hora de calcular.
  if (dados.precoKwhExcedente !== undefined) {

    if (dados.precoKwhExcedente === "" || dados.precoKwhExcedente === null) {
      dados.precoKwhExcedente = null;
    } else {

      const preco = Number(dados.precoKwhExcedente);

      if (!Number.isFinite(preco) || preco < 0) {
        throw new Error('Preço por kWh excedente deve ser um número válido (0 ou mais).');
      }

      dados.precoKwhExcedente = preco;

    }

  }

  delete dados.id;
  delete dados.createdAt;
  delete dados.updatedAt;
  delete dados.locadorRel;
  delete dados.contratos;
  delete dados.kitnetsRelacionadas;

  // Pedido do usuário em 27/11/2026: vencimento não existe mais no
  // nível de Residência -- só por kitnet (Kitnet.diaVencimento). Campo
  // continua existindo na tabela (histórico), só não é mais escrito por
  // aqui.
  delete dados.vencimento;

  return dados;

};

const listar = (usuario) => {
  return prisma.unidade.findMany({
    where: filtroUnidade(usuario),
    include: {
      locadorRel: true
    },
    // Por nome (ex.: "VIME I", "VIME II", "VIME III"...) em vez de data
    // de criação -- fica na ordem que faz sentido pra quem tá olhando
    // a lista, não na ordem em que foram cadastradas.
    orderBy: {
      nome: 'asc'
    }
  });
};

const buscarPorId = (id) => {
  return prisma.unidade.findUnique({
    where: { id },
    include: {
      locadorRel: true
    }
  });
};

const criar = async (dados, autor = null) => {

  dados = sanitizar(dados);

  // 'vencimento' não existe mais no cadastro de Residência (sanitizar
  // sempre remove o campo acima) -- ignora aqui pra não depender de
  // limpar manualmente uma config antiga de campo obrigatório que ainda
  // reste salva no banco pra este módulo.
  await campoObrigatorioService.validar('residencia', dados, { ignorar: ['vencimento'] });

  const unidade = await prisma.unidade.create({
    data: dados
  });

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "RESIDENCIAS",
    registroId: unidade.id,
    acao: "CRIAR",
    valorAnterior: null,
    valorNovo: unidade
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "RESIDENCIAS",
    acao: "CRIAR",
    descricao: `Residência "${unidade.nome}" cadastrada por ${autor?.nome || "Sistema"}.`
  });

  // Gera as kitnets automaticamente na quantidade informada no
  // cadastro da residência -- evita ter que criar uma por uma depois.
  const quantidade = unidade.kitnets || 0;

  if (quantidade > 0) {

    const kitnets = Array.from({ length: quantidade }, (_, i) => ({
      numero: String(i + 1).padStart(2, '0'),
      metragem: 20,
      aluguel: unidade.aluguel || 0,
      unidadeId: unidade.id,
    }));

    await prisma.kitnet.createMany({ data: kitnets });

    // Nascem todas vazias (status padrão DISPONIVEL) -- mesmo gatilho
    // de vistoria automática das que ficaram vazias depois de ocupadas.
    // createMany não devolve os ids criados, por isso busca de novo.
    const criadas = await prisma.kitnet.findMany({
      where: { unidadeId: unidade.id, numero: { in: kitnets.map((k) => k.numero) } },
      select: { id: true },
    });

    criadas.forEach((k) => gerarVistoriaDeEntrega(k.id));

  }

  return unidade;

};

// Depois de editar a residência, mantém as kitnets em sincronia:
// - quantidade menor -> apaga o excedente (só vagas -- nunca uma
//   kitnet ocupada, isso apagaria inquilino/contrato junto)
// - quantidade maior -> cria as que faltam, continuando a numeração
// - aluguel mudou -> propaga pras kitnets que nunca foram editadas
//   manualmente (aluguelManual: false)
const sincronizarKitnets = async (antes, depois) => {

  const kitnets = await prisma.kitnet.findMany({
    where: { unidadeId: depois.id },
    orderBy: { numero: 'asc' },
  });

  const aluguelMudou = (depois.aluguel ?? null) !== (antes.aluguel ?? null);

  if (aluguelMudou) {

    const novoValor = depois.aluguel || 0;

    const kitnetsAfetadas = kitnets.filter((k) => !k.aluguelManual);

    await prisma.kitnet.updateMany({
      where: { unidadeId: depois.id, aluguelManual: false },
      data: { aluguel: novoValor },
    });

    // Mesma propagação pra Contrato/Receita que a edição direta de uma
    // kitnet já faz (kitnetService.atualizar) -- sem isso, reajustar o
    // aluguel pela Residência inteira só atualizava as kitnets, e
    // contrato/receita ficavam desatualizados só porque o caminho foi
    // o de cima (Residência) em vez do de baixo (Kitnet). Pedido do
    // usuário em 01/12/2026.
    for (const kitnet of kitnetsAfetadas) {
      await kitnetService.propagarAluguelParaContratoEReceitas(kitnet.id, novoValor);
    }

  }

  const alvo = depois.kitnets || 0;
  const diferenca = alvo - kitnets.length;

  if (diferenca > 0) {

    const maiorNumero = kitnets.reduce((max, k) => {
      const n = parseInt(k.numero, 10);
      return Number.isNaN(n) ? max : Math.max(max, n);
    }, 0);

    const novas = Array.from({ length: diferenca }, (_, i) => ({
      numero: String(maiorNumero + i + 1).padStart(2, '0'),
      metragem: 20,
      aluguel: depois.aluguel || 0,
      unidadeId: depois.id,
    }));

    await prisma.kitnet.createMany({ data: novas });

    const criadas = await prisma.kitnet.findMany({
      where: { unidadeId: depois.id, numero: { in: novas.map((k) => k.numero) } },
      select: { id: true },
    });

    criadas.forEach((k) => gerarVistoriaDeEntrega(k.id));

  } else if (diferenca < 0) {

    const aRemover = Math.abs(diferenca);

    // "status" (não "ocupada") é o campo que reflete a tela de Kitnets
    // de verdade -- os dois podem ficar dessincronizados quando o
    // status é trocado manualmente, e usar "ocupada" aqui já quase
    // apagou kitnet ocupada de verdade nesta base.
    const candidatas = kitnets
      .filter((k) => k.status !== 'OCUPADA')
      .sort((a, b) => (parseInt(b.numero, 10) || 0) - (parseInt(a.numero, 10) || 0))
      .slice(0, aRemover);

    if (candidatas.length > 0) {
      await prisma.kitnet.deleteMany({
        where: { id: { in: candidatas.map((k) => k.id) } },
      });
    }

    // Se não tinha vaga suficiente pra apagar (kitnets ocupadas no
    // caminho), o total real fica acima do pedido -- avisa o usuário
    // em vez de falhar a edição inteira.
    if (candidatas.length < aRemover) {
      return `Não foi possível reduzir para ${alvo} kitnet(s): ${
        aRemover - candidatas.length
      } kitnet(s) em excesso está(ão) ocupada(s) e não foi(ram) removida(s). Desocupe-a(s) primeiro.`;
    }

  }

  return null;

};

const atualizar = async (id, dados, autor = null) => {

  dados = sanitizar(dados);

  const antes = await prisma.unidade.findUnique({ where: { id } });

  if (!antes) {
    throw new Error('Residência não encontrada.');
  }

  // Atualização parcial não pode reprovar por "faltar" um campo que já
  // está preenchido desde a criação -- valida o resultado final
  // (antes + alterações), não só o pedaço enviado nesta chamada.
  await campoObrigatorioService.validar('residencia', { ...antes, ...dados }, { ignorar: ['vencimento'] });

  const unidade = await prisma.unidade.update({
    where: { id },
    data: dados
  });

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "RESIDENCIAS",
    registroId: unidade.id,
    acao: "ATUALIZAR",
    valorAnterior: antes,
    valorNovo: unidade
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "RESIDENCIAS",
    acao: "ATUALIZAR",
    descricao: `Residência "${unidade.nome}" atualizada por ${autor?.nome || "Sistema"}.`
  });

  const avisoKitnets = await sincronizarKitnets(antes, unidade);

  return avisoKitnets ? { ...unidade, avisoKitnets } : unidade;
};

// Excluir a residência derruba (cascade no banco) todos os kitnets e
// vistorias dela junto -- sem isso, notificação velha ("Vistoria
// pendente"/"urgente") fica apontando pra um link que não existe mais,
// pra sempre (ver vistoriaController.buscarPorId pra auto-cura das que
// já ficaram órfãs antes dessa correção).
const remover = async (id, autor = null) => {

  const vistorias = await prisma.vistoria.findMany({
    where: { OR: [{ unidadeId: id }, { kitnet: { unidadeId: id } }] },
    select: { id: true },
  });

  const alvo = await prisma.unidade.findUnique({ where: { id } });

  const removido = await prisma.unidade.delete({
    where: { id }
  });

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "RESIDENCIAS",
    registroId: id,
    acao: "EXCLUIR",
    valorAnterior: alvo,
    valorNovo: null
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "RESIDENCIAS",
    acao: "EXCLUIR",
    descricao: `Residência "${alvo?.nome || id}" excluída por ${autor?.nome || "Sistema"}.`
  });

  await Promise.all(
    vistorias.map((v) => notificacaoService.removerPorLink(`/vistorias/${v.id}`))
  );

  return removido;

};

module.exports = {
  listar,
  buscarPorId,
  criar,
  atualizar,
  remover
};
