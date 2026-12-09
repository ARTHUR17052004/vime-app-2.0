const prisma = require("../config/prisma");
const tuyaFechaduraService = require("../services/tuyaFechaduraService");

// Mesmo padrão de energiaService.statusPorKitnetId -- nunca derruba a
// chamada por causa da fechadura offline/sem resposta, devolve o erro
// só dela (base com os dados da kitnet continua voltando normal).
const statusDaKitnet = async (req, res) => {

  const kitnet = await prisma.kitnet.findUnique({
    where: { id: req.params.kitnetId },
    include: { unidade: true },
  });

  if (!kitnet) {
    return res.status(404).json({ success: false, message: "Kitnet não encontrada." });
  }

  const base = {
    id: kitnet.id,
    nome: kitnet.nome || `Kitnet ${kitnet.numero}`,
    numero: kitnet.numero,
    unidadeId: kitnet.unidadeId,
    unidadeNome: kitnet.unidade?.nome || null,
    fechaduraDeviceId: kitnet.fechaduraDeviceId,
  };

  if (!kitnet.fechaduraDeviceId) {
    return res.status(200).json({ success: true, data: { ...base, conectado: false } });
  }

  try {

    const leitura = await tuyaFechaduraService.obterStatus(kitnet.fechaduraDeviceId);

    return res.status(200).json({
      success: true,
      data: { ...base, conectado: true, online: true, ...leitura },
    });

  } catch (erro) {

    return res.status(200).json({
      success: true,
      data: { ...base, conectado: true, online: false, erro: erro.message },
    });

  }

};

const info = async (req, res) => {

  const dados = await tuyaFechaduraService.obterInfo(req.params.deviceId);

  return res.status(200).json({ success: true, data: dados });

};

const status = async (req, res) => {

  const dados = await tuyaFechaduraService.obterStatus(req.params.deviceId);

  return res.status(200).json({ success: true, data: dados });

};

const trancar = async (req, res) => {

  await tuyaFechaduraService.trancar(req.params.deviceId);

  return res.status(200).json({ success: true, message: "Fechadura trancada." });

};

const destrancar = async (req, res) => {

  // Senha/permissão já conferidas pelo exigirConfirmacaoDestrancarFechadura
  // (permissaoMiddleware) antes de chegar aqui.
  await tuyaFechaduraService.destrancar(req.params.deviceId);

  return res.status(200).json({ success: true, message: "Fechadura destrancada." });

};

const credenciais = async (req, res) => {

  const dados = await tuyaFechaduraService.listarCredenciais(req.params.deviceId);

  return res.status(200).json({ success: true, data: dados });

};

const excluirCredencial = async (req, res) => {

  // Senha/permissão já conferidas pelo exigirConfirmacaoExcluirCredencialFechadura.
  const { userId, tipo, unlockSn } = req.body;

  await tuyaFechaduraService.excluirCredencial(req.params.deviceId, { userId, tipo, unlockSn });

  return res.status(200).json({ success: true, message: "Credencial excluída." });

};

module.exports = {
  statusDaKitnet,
  info,
  status,
  trancar,
  destrancar,
  credenciais,
  excluirCredencial,
};
