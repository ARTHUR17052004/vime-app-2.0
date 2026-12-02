const energiaService = require('../services/energiaService');

const listarRede = async (req, res) => {

  const kitnets = await energiaService.listarRede();

  return res.status(200).json({ success: true, data: kitnets });

};

const statusDaKitnet = async (req, res) => {

  const dados = await energiaService.statusPorKitnetId(req.params.kitnetId);

  return res.status(200).json({ success: true, data: dados });

};

module.exports = {
  listarRede,
  statusDaKitnet,
};
