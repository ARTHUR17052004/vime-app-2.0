const naoConformidadeService = require("../services/naoConformidadeService");

const listar = async (req, res) => {

  const dados = await naoConformidadeService.gerar(req.usuario);

  return res.json({ success: true, data: dados });

};

module.exports = { listar };
