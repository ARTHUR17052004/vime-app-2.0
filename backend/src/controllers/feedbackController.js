const feedbackService = require('../services/feedbackService');
const QRCode = require('qrcode');

const FRONTEND_URL = process.env.FRONTEND_URL || 'https://vimesistema.online';

const listar = async (req, res) => {

  const feedbacks = await feedbackService.listar(req.usuario);

  res.json(feedbacks);

};

const atualizarStatus = async (req, res) => {

  try {

    const feedback = await feedbackService.atualizarStatus(req.params.id, req.body.status, req.usuario);

    res.json(feedback);

  } catch (erro) {

    res.status(400).json({ success: false, message: erro.message });

  }

};

const remover = async (req, res) => {

  try {

    await feedbackService.remover(req.params.id, req.usuario);

    res.json({ success: true });

  } catch (erro) {

    res.status(400).json({ success: false, message: erro.message });

  }

};

// QR Code fixo por kitnet -- aponta sempre pro mesmo link (nunca muda
// entre locações diferentes), devolvido já como data URL (PNG base64)
// pra dar pra mostrar/baixar direto no front sem endpoint de imagem à parte.
const gerarQrCode = async (req, res) => {

  try {

    const link = `${FRONTEND_URL}/feedback/${req.params.id}`;

    const dataUrl = await QRCode.toDataURL(link);

    res.json({ link, qrCode: dataUrl });

  } catch (erro) {

    res.status(500).json({ success: false, message: 'Erro ao gerar o QR Code.' });

  }

};

module.exports = {
  listar,
  atualizarStatus,
  remover,
  gerarQrCode,
};
