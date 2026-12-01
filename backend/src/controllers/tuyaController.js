const tuyaService = require("../services/tuyaService");

const info = async (req, res) => {

  const dados = await tuyaService.obterInfo(req.params.deviceId);

  return res.status(200).json({ success: true, data: dados });

};

const status = async (req, res) => {

  const dados = await tuyaService.obterStatus(req.params.deviceId);

  return res.status(200).json({ success: true, data: dados });

};

const ligar = async (req, res) => {

  await tuyaService.ligar(req.params.deviceId);

  return res.status(200).json({ success: true, message: "Disjuntor ligado." });

};

const desligar = async (req, res) => {

  // Senha/permissão já conferidas pelo exigirConfirmacaoDesligarDisjuntor
  // (permissaoMiddleware) antes de chegar aqui.
  await tuyaService.desligar(req.params.deviceId);

  return res.status(200).json({ success: true, message: "Disjuntor desligado." });

};

module.exports = {
  info,
  status,
  ligar,
  desligar,
};
