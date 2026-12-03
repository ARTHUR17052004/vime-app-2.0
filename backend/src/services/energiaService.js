const prisma = require('../config/prisma');
const tuyaService = require('./tuyaService');
const contaPagamentoService = require('./contaPagamentoService');
const { multaJurosPadrao } = require('./receitaService');
const { emitirAtualizacao } = require('../socket');

// Rede de Energia -- disjuntor Tuya por kitnet (pedido do usuário em
// 02/12/2026). O medidor da Tuya só sabe o total ACUMULADO desde
// sempre (forward_energy_total nunca zera sozinho); o "consumo do
// ciclo atual" é sempre (leitura de agora - leituraBaseEnergiaKwh),
// onde a base é gravada automaticamente na primeira leitura depois que
// alguém preenche o Device ID na kitnet -- ninguém precisa zerar nada
// na mão, só conectar o disjuntor físico e preencher o ID.
const LIMIAR_AMARELO = 0.7; // 70% do limite já acende o amarelo

const corDoStatus = (percentual) => {
  if (percentual === null || percentual === undefined) return null;
  if (percentual >= 1) return 'vermelho';
  if (percentual >= LIMIAR_AMARELO) return 'amarelo';
  return 'verde';
};

const obterPrecoKwhExcedente = async () => {
  const config = await prisma.configuracao.findFirst({ orderBy: { id: 'asc' } });
  return config?.precoKwhExcedente || 0;
};

const montarBase = (kitnet) => ({
  id: kitnet.id,
  nome: kitnet.nome || `Kitnet ${kitnet.numero}`,
  numero: kitnet.numero,
  unidadeId: kitnet.unidadeId,
  unidadeNome: kitnet.unidade?.nome || null,
  disjuntorDeviceId: kitnet.disjuntorDeviceId,
  limiteEnergiaKwh: kitnet.limiteEnergiaKwh,
});

// Status completo de UMA kitnet -- usado tanto na lista geral (Rede de
// Energia) quanto na tela individual da kitnet. Nunca derruba a
// chamada inteira por causa de uma kitnet com disjuntor offline/sem
// resposta -- devolve o erro só daquela, as outras continuam normais.
// precoKwhExcedente vem de fora (buscado 1x só, nunca por kitnet) pra
// não bater na Configuracao 117 vezes numa listagem só.
const statusDaKitnet = async (kitnet, precoKwhExcedente) => {

  const base = montarBase(kitnet);

  if (!kitnet.disjuntorDeviceId) {
    return { ...base, conectado: false };
  }

  try {

    const leitura = await tuyaService.obterStatus(kitnet.disjuntorDeviceId);

    // Primeira leitura depois de conectar o disjuntor físico -- ainda
    // sem baseline nenhuma gravada. O ciclo começa AGORA, a partir do
    // total acumulado atual, pra nunca contar nada de antes da kitnet
    // ter sido conectada.
    let leituraBase = kitnet.leituraBaseEnergiaKwh;

    if ((leituraBase === null || leituraBase === undefined) && leitura.consumoAcumuladoKwh != null) {

      leituraBase = leitura.consumoAcumuladoKwh;

      await prisma.kitnet.update({
        where: { id: kitnet.id },
        data: { leituraBaseEnergiaKwh: leituraBase, energiaCicloDesde: new Date() },
      });

    }

    const consumoCicloKwh =
      leitura.consumoAcumuladoKwh != null && leituraBase != null
        ? Math.max(0, leitura.consumoAcumuladoKwh - leituraBase)
        : null;

    const percentual =
      consumoCicloKwh != null && kitnet.limiteEnergiaKwh
        ? consumoCicloKwh / kitnet.limiteEnergiaKwh
        : null;

    // "Quanto vai pagar de excedente" -- pedido do usuário em
    // 03/12/2026: clicar na kitnet no vermelho mostra esse cálculo
    // (consumo acima do limite x preço por kWh), mesmo cálculo que o
    // job diário usa pra gerar a receita de verdade sozinho.
    const excedenteKwh =
      consumoCicloKwh != null && kitnet.limiteEnergiaKwh && consumoCicloKwh > kitnet.limiteEnergiaKwh
        ? consumoCicloKwh - kitnet.limiteEnergiaKwh
        : 0;

    const valorExcedenteCalculado = excedenteKwh * (precoKwhExcedente || 0);

    return {
      ...base,
      conectado: true,
      online: true,
      ligado: leitura.ligado,
      tensao: leitura.tensao,
      corrente: leitura.corrente,
      potencia: leitura.potencia,
      temperaturaC: leitura.temperaturaC,
      consumoCicloKwh,
      percentual,
      status: corDoStatus(percentual),
      excedenteKwh,
      valorExcedenteCalculado,
    };

  } catch (erro) {

    return { ...base, conectado: true, online: false, erro: erro.message };

  }

};

// Lista TODAS as kitnets (conectadas ou não) -- a tela "Rede de
// Energia" mostra todas empilhadas, cada uma com seu medidor, mesmo as
// que ainda não têm disjuntor físico ligado (aparecem "sem disjuntor",
// esperando só ser conectada).
const listarRede = async () => {

  const [kitnets, precoKwhExcedente] = await Promise.all([
    prisma.kitnet.findMany({
      include: { unidade: true },
      orderBy: [{ unidade: { nome: 'asc' } }, { numero: 'asc' }],
    }),
    obterPrecoKwhExcedente(),
  ]);

  return Promise.all(kitnets.map((k) => statusDaKitnet(k, precoKwhExcedente)));

};

const statusPorKitnetId = async (kitnetId) => {

  const [kitnet, precoKwhExcedente] = await Promise.all([
    prisma.kitnet.findUnique({
      where: { id: kitnetId },
      include: { unidade: true },
    }),
    obterPrecoKwhExcedente(),
  ]);

  if (!kitnet) {
    throw new Error('Kitnet não encontrada.');
  }

  return statusDaKitnet(kitnet, precoKwhExcedente);

};

// Gera sozinha a receita "Excedente" de cada kitnet que passou do
// limite -- pedido do usuário em 03/12/2026: automático (não espera
// ninguém clicar em nada), mas o valor pode ser conferido a qualquer
// momento em statusDaKitnet (valorExcedenteCalculado), antes ou depois
// de gerada. Fecha o ciclo (reseta a leitura-base) só DEPOIS de criar
// a cobrança -- nunca cobra a mesma ultrapassagem duas vezes, e o
// consumo volta a contar do zero pro próximo período. Sem conta
// (preço do kWh zerado) ou sem contrato ATIVO pra cobrar, não gera
// nada e não fecha o ciclo -- tenta de novo no dia seguinte.
const gerarCobrancasExcedente = async () => {

  const precoKwhExcedente = await obterPrecoKwhExcedente();

  if (!precoKwhExcedente) {
    return { geradas: 0, motivo: 'precoNaoConfigurado' };
  }

  const kitnets = await prisma.kitnet.findMany({
    where: { disjuntorDeviceId: { not: null }, limiteEnergiaKwh: { not: null } },
    include: { unidade: true },
  });

  let geradas = 0;
  const erros = [];

  for (const kitnet of kitnets) {

    try {

      const leitura = await tuyaService.obterStatus(kitnet.disjuntorDeviceId);

      if (leitura.consumoAcumuladoKwh == null) continue;

      // Ainda sem baseline (disjuntor conectado agora mesmo) -- só
      // inicia o ciclo, nada a cobrar ainda (não tem "antes" pra
      // comparar).
      if (kitnet.leituraBaseEnergiaKwh === null || kitnet.leituraBaseEnergiaKwh === undefined) {
        await prisma.kitnet.update({
          where: { id: kitnet.id },
          data: { leituraBaseEnergiaKwh: leitura.consumoAcumuladoKwh, energiaCicloDesde: new Date() },
        });
        continue;
      }

      const consumoCicloKwh = Math.max(0, leitura.consumoAcumuladoKwh - kitnet.leituraBaseEnergiaKwh);

      if (consumoCicloKwh <= kitnet.limiteEnergiaKwh) continue;

      const excedenteKwh = consumoCicloKwh - kitnet.limiteEnergiaKwh;
      const valor = Math.round(excedenteKwh * precoKwhExcedente * 100) / 100;

      const contrato = await prisma.contrato.findFirst({
        where: { kitnetId: kitnet.id, status: 'ATIVO' },
      });

      if (!contrato) {
        console.warn(`[energia] Kitnet ${kitnet.id} (${kitnet.unidade?.nome} ${kitnet.numero}) excedeu o limite mas não tem contrato ATIVO pra cobrar -- aguardando.`);
        continue;
      }

      const contaDoContrato = await contaPagamentoService.resolverParaKitnet(kitnet.id, contrato.locadorId);
      const { multaValor, jurosValor } = multaJurosPadrao(contaDoContrato);

      const vencimento = new Date();
      vencimento.setDate(vencimento.getDate() + 10);

      await prisma.receita.create({
        data: {
          contratoId: contrato.id,
          categoria: 'Excedente',
          descricao: `Excedente de energia -- ${excedenteKwh.toFixed(1)} kWh acima do limite (${kitnet.unidade?.nome || ''} ${kitnet.numero})`,
          valor,
          vencimento,
          status: 'PENDENTE',
          multaValor,
          jurosValor,
        },
      });

      // Fecha o ciclo DEPOIS de cobrar -- o próximo período já começa
      // do zero, nunca soma com o que acabou de ser faturado.
      await prisma.kitnet.update({
        where: { id: kitnet.id },
        data: { leituraBaseEnergiaKwh: leitura.consumoAcumuladoKwh, energiaCicloDesde: new Date() },
      });

      geradas++;

    } catch (erro) {

      erros.push({ kitnetId: kitnet.id, erro: erro.message });

    }

  }

  if (geradas > 0) emitirAtualizacao('receita');

  return { geradas, total: kitnets.length, erros };

};

module.exports = {
  listarRede,
  statusPorKitnetId,
  gerarCobrancasExcedente,
};
