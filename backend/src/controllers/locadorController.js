const locadorService = require('../services/locadorService');

const listar = async (req, res) => {
  const locadores = await locadorService.listar(req.usuario);
  res.json(locadores);
};

const listarOpcoes = async (req, res) => {
  const locadores = await locadorService.listarOpcoes();
  res.json({ success: true, data: locadores });
};

const criar = async (req, res) => {
  const locador = await locadorService.criar(req.body, req.usuario);
  res.status(201).json(locador);
};

const atualizar = async (req, res) => {
  const locador = await locadorService.atualizar(
    req.params.id,
    req.body,
    req.usuario
  );

  res.json(locador);
};

const remover = async (req, res) => {
  await locadorService.remover(req.params.id, req.usuario);

  res.json({
    mensagem: 'Locador removido com sucesso'
  });
};

module.exports = {
  listar,
  listarOpcoes,
  criar,
  atualizar,
  remover
};