const solicitacaoService = require('../services/solicitacaoService');

const listar = async (req, res) => {

  const solicitacoes = await solicitacaoService.listar(req.usuario);

  res.json(solicitacoes);

};

const buscarPorId = async (req, res) => {

  const solicitacao = await solicitacaoService.buscarPorId(req.params.id);

  if (!solicitacao) {

    return res.status(404).json({
      mensagem: 'Solicitação não encontrada.'
    });

  }

  res.json(solicitacao);

};

const criar = async (req, res) => {

  const solicitacao = await solicitacaoService.criar(
    req.body,
    req.usuario
  );

  res.status(201).json(solicitacao);

};

const atualizar = async (req, res) => {

  const solicitacao = await solicitacaoService.atualizar(
    req.params.id,
    req.body,
    req.usuario
  );

  res.json(solicitacao);

};

const remover = async (req, res) => {

  await solicitacaoService.remover(req.params.id, req.usuario);

  res.json({
    mensagem: 'Solicitação removida com sucesso.'
  });

};

const responderAprovacao = async (req, res) => {

  const solicitacao = await solicitacaoService.responderAprovacao(
    req.params.id,
    req.body.resposta,
    req.usuario
  );

  res.json(solicitacao);

};

const obterConfigAprovador = async (req, res) => {

  const configuracao = await solicitacaoService.obterConfigAprovador();

  res.json(configuracao);

};

const definirAprovador = async (req, res) => {

  const configuracao = await solicitacaoService.definirAprovador(
    req.body.usuarioId || null,
    req.usuario
  );

  res.json(configuracao);

};

module.exports = {
  listar,
  buscarPorId,
  criar,
  atualizar,
  remover,
  responderAprovacao,
  obterConfigAprovador,
  definirAprovador,
};