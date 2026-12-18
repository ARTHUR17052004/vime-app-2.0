const centroCustoService = require("../services/centroCustoService");

const listar = async (req, res) => {
  const dados = await centroCustoService.listar();
  res.json({ success: true, data: dados });
};

const criar = async (req, res) => {
  const dados = await centroCustoService.criar(req.body, req.usuario);
  res.json({ success: true, data: dados });
};

const atualizar = async (req, res) => {
  const dados = await centroCustoService.atualizar(req.params.id, req.body, req.usuario);
  res.json({ success: true, data: dados });
};

const remover = async (req, res) => {
  const dados = await centroCustoService.remover(req.params.id, req.usuario);
  res.json({ success: true, data: dados });
};

module.exports = {
  listar,
  criar,
  atualizar,
  remover,
};
