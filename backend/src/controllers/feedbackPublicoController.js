const feedbackService = require('../services/feedbackService');

const buscarKitnet = async (req, res) => {

  const kitnet = await feedbackService.buscarKitnetPublico(req.params.kitnetId);

  if (!kitnet) {
    return res.status(404).json({ success: false, message: 'Kitnet não encontrada.' });
  }

  res.json(kitnet);

};

const criar = async (req, res) => {

  try {

    await feedbackService.criarPublico({
      kitnetId: req.params.kitnetId,
      categoria: req.body.categoria,
      descricao: req.body.descricao,
      nomeInformado: req.body.nomeInformado,
      contatoInformado: req.body.contatoInformado,
    });

    res.json({ success: true });

  } catch (erro) {

    res.status(400).json({ success: false, message: erro.message });

  }

};

module.exports = {
  buscarKitnet,
  criar,
};
