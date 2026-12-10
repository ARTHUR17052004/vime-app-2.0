const { chavesDoEscopo, filtrarDocumentos } = require("../utils/escopoClicksign");
const clicksignService = require("../services/clicksignService");
const ClicksignApi = require("../services/ClicksignApi");
const contratoService = require("../services/contratoService");

const config = async (req, res) => {
  return res.json({
    success: true,
    data: await clicksignService.config()
  });
};

const status = async (req, res) => {
  return res.json({
    success: true,
    data: await clicksignService.status()
  });
};

const testarConexao = async (req, res) => {

  const resultado = await clicksignService.testarConexao();

  return res.status(resultado.success ? 200 : 400).json({
    success: resultado.success,
    message: resultado.mensagem,
    data: resultado
  });

};

const enviarDocumento = async (req, res) => {

  const dados = await clicksignService.enviarDocumento(req.body);

  return res.json({
    success: true,
    data: dados
  });

};

const sincronizar = async (req, res) => {

  const dados = await clicksignService.sincronizar();

  return res.json({
    success: true,
    data: dados
  });

};

// Contratos (fluxo de envelope, API v3) enviados pra assinatura --
// completa o painel de /clicksign, que sozinho só enxerga a API v1
// (documentos avulsos).
const listarContratosEnviados = async (req, res) => {

  const contratos = await contratoService.listarEnviadosClicksign(req.usuario);

  return res.json({
    success: true,
    data: contratos
  });

};

// ==========================
// API CLICKSIGN
// ==========================

const listarDocumentosApi = async (req, res) => {

  let dados = await ClicksignApi.listarDocumentos();

  // Conta única da empresa: usuário restrito a um locador só vê os
  // documentos dos contratos dele.
  if (req.usuario?.locadorId) {
    dados = filtrarDocumentos(dados, await chavesDoEscopo(req.usuario));
  }

  return res.json({
    success: true,
    data: dados
  });

};

const criarDocumentoApi = async (req, res) => {

  const dados = await ClicksignApi.criarDocumento(req.body);

  return res.json({
    success: true,
    data: dados
  });

};

const buscarDocumentoApi = async (req, res) => {

  const dados = await ClicksignApi.buscarDocumento(req.params.id);

  return res.json({
    success: true,
    data: dados
  });

};

const baixarArquivoDocumento = async (req, res) => {

  const buffer = await ClicksignApi.baixarArquivoDocumento(req.params.id);

  // "inline" -- "attachment" no celular só dispara um download sem
  // feedback visível (ver mesmo ajuste em contratoController.baixarPdf).
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="documento-clicksign.pdf"`);

  return res.send(buffer);

};

const cancelarDocumento = async (req, res) => {

  const dados = await ClicksignApi.cancelarDocumento(req.params.id);

  return res.json({
    success: true,
    data: dados
  });

};

const enviarAssinatura = async (req, res) => {

  const dados = await ClicksignApi.enviarAssinatura(
    req.params.id,
    req.body
  );

  return res.json({
    success: true,
    data: dados
  });

};

const webhook = async (req, res) => {

  const { valido, motivo } = await clicksignService.verificarAssinaturaWebhook(req);

  if (!valido) {

    console.warn(`[Clicksign Webhook] Assinatura rejeitada (${motivo}) -- ignorando aviso.`);

    return res.status(401).json({
      success: false,
      message: "Assinatura inválida."
    });

  }

  const dados = await clicksignService.processarWebhook(req.body);

  return res.json(dados);

};

module.exports = {
  config,
  status,
  testarConexao,

  enviarDocumento,
  sincronizar,
  listarContratosEnviados,

  listarDocumentosApi,
  criarDocumentoApi,
  buscarDocumentoApi,
  baixarArquivoDocumento,
  cancelarDocumento,
  enviarAssinatura,
  webhook
};