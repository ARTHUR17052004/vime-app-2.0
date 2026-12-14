const assistenteService = require("../services/assistenteService");
const assistenteConversaService = require("../services/assistenteConversaService");

const chat = async (req, res) => {
  try {

    const dados = await assistenteService.responderChat(req.usuario, {
      conversaId: req.body.conversaId,
      mensagem: req.body.mensagem,
    });

    return res.status(200).json({ success: true, data: dados });

  } catch (error) {

    return res.status(500).json({ success: false, message: error.message });

  }
};

const listarConversas = async (req, res) => {
  try {

    const dados = await assistenteConversaService.listarConversas(req.usuario, { busca: req.query.busca });

    return res.status(200).json({ success: true, data: dados });

  } catch (error) {

    return res.status(500).json({ success: false, message: error.message });

  }
};

const buscarConversa = async (req, res) => {
  try {

    const dados = await assistenteConversaService.buscarConversa(req.usuario, req.params.id);

    return res.status(200).json({ success: true, data: dados });

  } catch (error) {

    return res.status(404).json({ success: false, message: error.message });

  }
};

const excluirConversa = async (req, res) => {
  try {

    await assistenteConversaService.excluirConversa(req.usuario, req.params.id);

    return res.status(200).json({ success: true });

  } catch (error) {

    return res.status(404).json({ success: false, message: error.message });

  }
};

module.exports = { chat, listarConversas, buscarConversa, excluirConversa };
