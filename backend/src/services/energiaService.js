const prisma = require('../config/prisma');
const tuyaService = require('./tuyaService');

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
const statusDaKitnet = async (kitnet) => {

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

  const kitnets = await prisma.kitnet.findMany({
    include: { unidade: true },
    orderBy: [{ unidade: { nome: 'asc' } }, { numero: 'asc' }],
  });

  return Promise.all(kitnets.map(statusDaKitnet));

};

const statusPorKitnetId = async (kitnetId) => {

  const kitnet = await prisma.kitnet.findUnique({
    where: { id: kitnetId },
    include: { unidade: true },
  });

  if (!kitnet) {
    throw new Error('Kitnet não encontrada.');
  }

  return statusDaKitnet(kitnet);

};

module.exports = {
  listarRede,
  statusPorKitnetId,
};
