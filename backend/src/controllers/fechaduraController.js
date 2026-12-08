const tuyaFechaduraService = require("../services/tuyaFechaduraService");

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

module.exports = {
  info,
  status,
  trancar,
  destrancar,
};
