const disjuntorPendenteService = require("../services/disjuntorPendenteService");

const listar = async (req, res) => {
  const dados = await disjuntorPendenteService.listar();
  return res.status(200).json({ success: true, data: dados });
};

const cadastrar = async (req, res) => {
  const resultado = await disjuntorPendenteService.cadastrar(req.body, req.usuario);
  return res.status(201).json({ success: true, data: resultado });
};

const remover = async (req, res) => {
  const motivo = req.query.motivo === "instalado" ? "instalado" : "removido";
  await disjuntorPendenteService.remover(req.params.id, req.usuario, motivo);
  return res.status(200).json({ success: true });
};

module.exports = { listar, cadastrar, remover };
