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

const concluirItem = async (req, res) => {

  const solicitacao = await solicitacaoService.concluirItem(
    req.params.id,
    Number(req.params.index),
    req.body,
    req.usuario
  );

  res.json(solicitacao);

};

// Serve a mídia (foto/vídeo) de UM produto como arquivo de verdade,
// com suporte a Range (usado pelo <video> do navegador) -- mesmo
// padrão de vistoriaController.midiaVistoria, ver comentário lá.
const midiaItem = async (req, res) => {

  const midia = await solicitacaoService.obterMidiaItem(req.params.id, Number(req.params.index));

  if (!midia) {
    return res.status(404).send('Mídia não encontrada.');
  }

  const { mime, buffer } = midia;
  const total = buffer.length;
  const range = req.headers.range;

  res.setHeader('Content-Type', mime);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');

  if (!range) {
    res.setHeader('Content-Length', total);
    return res.status(200).send(buffer);
  }

  const match = /^bytes=(\d*)-(\d*)$/.exec(range);

  if (!match) {
    res.setHeader('Content-Range', `bytes */${total}`);
    return res.status(416).end();
  }

  const inicio = match[1] ? parseInt(match[1], 10) : 0;
  const fim = match[2] ? Math.min(parseInt(match[2], 10), total - 1) : total - 1;

  if (inicio >= total || inicio > fim) {
    res.setHeader('Content-Range', `bytes */${total}`);
    return res.status(416).end();
  }

  res.status(206);
  res.setHeader('Content-Range', `bytes ${inicio}-${fim}/${total}`);
  res.setHeader('Content-Length', fim - inicio + 1);
  res.send(buffer.subarray(inicio, fim + 1));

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
  concluirItem,
  midiaItem,
};