const contratoService = require('../services/contratoService');
const contratoDocumentoService = require('../services/contratoDocumentoService');
const ClicksignApiV3 = require('../services/ClicksignApiV3');

// Usuário restrito a um locador não pode mexer num contrato de fora
// da sua área só porque descobriu o id (a listagem já não mostra, mas
// a rota em si não sabia disso até aqui).
const foraDoEscopo = async (req) => {

  if (!req.usuario?.locadorId) return false;

  const contrato = await contratoService.buscarPorId(req.params.id, req.usuario);

  return !contrato;

};

const listar = async (req, res) => {

  const contratos = await contratoService.listar(req.usuario);

  return res.json({
    success: true,
    data: contratos
  });

};

const buscarPorId = async (req, res) => {

  const contrato = await contratoService.buscarPorId(req.params.id, req.usuario);

  if (!contrato) {
    return res.status(404).json({
      success: false,
      message: 'Contrato não encontrado.'
    });
  }

  return res.json({
    success: true,
    data: contrato
  });

};

const baixarPdf = async (req, res) => {

  const contrato = await contratoService.buscarPorId(req.params.id, req.usuario);

  if (!contrato) {
    return res.status(404).json({
      success: false,
      message: 'Contrato não encontrado.'
    });
  }

  let buffer;
  let assinado = false;

  // Se já foi enviado pra Clicksign, tenta baixar o arquivo real de lá
  // (com a autenticação/assinatura deles aplicada). Se não der — ainda
  // não foi assinado, ou algo falhou — cai pro PDF gerado pelo VIME
  // (usado também como "demonstrativo" antes do envio).
  if (contrato.clicksignEnvelopeId && contrato.clicksignDocumentKey) {

    try {
      buffer = await ClicksignApiV3.baixarArquivoDocumento(contrato.clicksignEnvelopeId, contrato.clicksignDocumentKey);
      assinado = true;
    } catch (err) {
      console.error('Não foi possível baixar o arquivo da Clicksign, usando o gerado pelo VIME:', err.message);
    }

  }

  if (!buffer) {
    const base64 = await contratoDocumentoService.gerarContratoPdfBase64(contrato);
    buffer = Buffer.from(base64, 'base64');
  }

  const nomeInquilino = (contrato.inquilino?.nome || 'contrato')
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-');

  const sufixo = assinado ? '-assinado' : '';

  // "inline" (não "attachment") -- com attachment, o celular só dispara
  // um download sem feedback visível e sem abrir nada, o que para o
  // usuário parece "não abre, não visualiza". Com inline, o navegador
  // mostra o PDF na própria aba (desktop e celular) e quem quiser
  // ainda baixa pelo botão de salvar do próprio visualizador.
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="contrato-${nomeInquilino}${sufixo}.pdf"`);

  return res.send(buffer);

};

const criar = async (req, res) => {

  const contrato = await contratoService.criar(req.body, req.usuario);

  return res.status(201).json({
    success: true,
    data: contrato
  });

};

const atualizar = async (req, res) => {

  console.log(`[contratoController.atualizar] recebido -- contrato=${req.params.id} usuario=${req.usuario?.nome} campos=${Object.keys(req.body || {}).join(",")}`);

  if (await foraDoEscopo(req)) {
    return res.status(404).json({ success: false, message: 'Contrato não encontrado.' });
  }

  try {

    const contrato = await contratoService.atualizar(
      req.params.id,
      req.body,
      req.usuario
    );

    console.log(`[contratoController.atualizar] sucesso -- contrato=${req.params.id}`);

    return res.json({
      success: true,
      data: contrato
    });

  } catch (erro) {

    // Mesmo tratamento do ajustarVencimento -- qualquer falha aqui
    // sempre volta como JSON com mensagem clara, nunca em silêncio
    // (bug relatado em 30/11/2026: edição de contrato falhando sem
    // deixar rastro nenhum, nem erro visível nem auditoria).
    console.error('[contratoController.atualizar] erro:', erro);

    return res.status(400).json({
      success: false,
      message: erro.message || 'Erro ao atualizar o contrato.'
    });

  }

};

const remover = async (req, res) => {

  if (await foraDoEscopo(req)) {
    return res.status(404).json({ success: false, message: 'Contrato não encontrado.' });
  }

  await contratoService.remover(req.params.id, req.usuario, req.body);

  return res.json({
    success: true,
    message: 'Contrato removido com sucesso.'
  });

};

const encerrar = async (req, res) => {

  if (await foraDoEscopo(req)) {
    return res.status(404).json({ success: false, message: 'Contrato não encontrado.' });
  }

  const contrato = await contratoService.encerrar(req.params.id, req.usuario, req.body);

  return res.json({
    success: true,
    data: contrato
  });

};

const reativar = async (req, res) => {

  if (await foraDoEscopo(req)) {
    return res.status(404).json({ success: false, message: 'Contrato não encontrado.' });
  }

  const contrato = await contratoService.reativar(req.params.id, req.usuario);

  return res.json({
    success: true,
    data: contrato
  });

};

// Arquivo do "Adicionar Contrato" (Arquivo de Contratos) -- o PDF/foto
// real do contrato em papel, diferente do /pdf acima (que é o template
// gerado pelo VIME). Guardado como base64 direto no banco, mesmo padrão
// de Usuario.foto/Inquilino.foto.
const uploadArquivo = async (req, res) => {

  if (await foraDoEscopo(req)) {
    return res.status(404).json({ success: false, message: 'Contrato não encontrado.' });
  }

  const { dados, tipo, nomeOriginal } = req.body;

  if (!dados) {
    return res.status(400).json({ success: false, message: 'Nenhum arquivo enviado.' });
  }

  const contrato = await contratoService.anexarArquivo(req.params.id, {
    arquivoDados: dados,
    arquivoTipo: tipo || 'application/octet-stream',
    arquivoNomeOriginal: nomeOriginal || 'contrato',
  });

  return res.json({ success: true, data: contrato });

};

const baixarArquivo = async (req, res) => {

  const contrato = await contratoService.buscarPorId(req.params.id, req.usuario);

  if (!contrato || !contrato.arquivoDados) {
    return res.status(404).json({ success: false, message: 'Este contrato não tem arquivo anexado.' });
  }

  const buffer = Buffer.from(contrato.arquivoDados, 'base64');

  // PDF e imagem o navegador sabe mostrar sozinho -- "inline" deixa
  // visualizar na hora (essencial no celular, onde "attachment" só
  // dispara um download sem feedback visível). Outros tipos (Word,
  // etc.) o navegador não exibe mesmo, então segue baixando.
  const tipo = contrato.arquivoTipo || 'application/octet-stream';
  const disposicao = tipo.startsWith('application/pdf') || tipo.startsWith('image/')
    ? 'inline'
    : 'attachment';

  res.setHeader('Content-Type', tipo);
  res.setHeader('Content-Disposition', `${disposicao}; filename="${contrato.arquivoNomeOriginal || 'contrato'}"`);

  return res.send(buffer);

};

const removerArquivo = async (req, res) => {

  if (await foraDoEscopo(req)) {
    return res.status(404).json({ success: false, message: 'Contrato não encontrado.' });
  }

  const contrato = await contratoService.anexarArquivo(req.params.id, {
    arquivoDados: null,
    arquivoTipo: null,
    arquivoNomeOriginal: null,
  });

  return res.json({ success: true, data: contrato });

};

const enviarClicksign = async (req, res) => {

  if (await foraDoEscopo(req)) {
    return res.status(404).json({ success: false, message: 'Contrato não encontrado.' });
  }

  const resultado = await contratoService.enviarParaClicksign(
    req.params.id,
    req.body?.signatariosExtras,
    req.usuario
  );

  return res.json({
    success: true,
    data: resultado
  });

};

// Botão manual de Aditivo de valor (pedido do usuário em 10/12/2026) --
// senha já conferida pelo exigirConfirmacaoAditivo antes de chegar aqui.
const gerarAditivo = async (req, res) => {

  if (await foraDoEscopo(req)) {
    return res.status(404).json({ success: false, message: 'Contrato não encontrado.' });
  }

  try {

    const aditivo = await contratoService.gerarAditivoClicksign(
      req.params.id,
      req.body?.valorNovo,
      req.usuario
    );

    return res.json({ success: true, data: aditivo });

  } catch (erro) {

    console.error('[gerarAditivo] erro:', erro);

    return res.status(400).json({
      success: false,
      message: erro.message || 'Erro ao gerar o aditivo.'
    });

  }

};

const listarAditivos = async (req, res) => {

  if (await foraDoEscopo(req)) {
    return res.status(404).json({ success: false, message: 'Contrato não encontrado.' });
  }

  const aditivos = await contratoService.listarAditivos(req.params.id);

  return res.json({ success: true, data: aditivos });

};

// Endpoint dedicado e enxuto só pro Dia de Vencimento -- try/catch
// próprio (em vez de deixar o errorMiddleware pegar) pra garantir que
// QUALQUER falha aqui sempre volta como JSON com mensagem clara pro
// usuário, nunca em silêncio. Log também no console do servidor pra
// sobrar rastro mesmo se, por algum motivo, a resposta não chegar no
// navegador.
const ajustarVencimento = async (req, res) => {

  if (await foraDoEscopo(req)) {
    return res.status(404).json({ success: false, message: 'Contrato não encontrado.' });
  }

  try {

    const contrato = await contratoService.ajustarVencimento(
      req.params.id,
      req.body.diaVencimento,
      req.usuario
    );

    return res.json({
      success: true,
      data: contrato
    });

  } catch (erro) {

    console.error('[ajustarVencimento] erro:', erro);

    return res.status(400).json({
      success: false,
      message: erro.message || 'Erro ao ajustar o dia de vencimento.'
    });

  }

};

module.exports = {
  listar,
  buscarPorId,
  baixarPdf,
  criar,
  atualizar,
  remover,
  encerrar,
  reativar,
  uploadArquivo,
  baixarArquivo,
  removerArquivo,
  enviarClicksign,
  ajustarVencimento,
  gerarAditivo,
  listarAditivos,
};