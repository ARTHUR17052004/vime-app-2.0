const express = require('express');

const router = express.Router();

const feedbackPublicoController = require('../controllers/feedbackPublicoController');

// Rota pública de propósito -- sem authMiddleware. É a página que o
// inquilino abre escaneando o QR Code fixo da kitnet, sem login nenhum.
router.get('/kitnets/:kitnetId', feedbackPublicoController.buscarKitnet);

router.post('/kitnets/:kitnetId', feedbackPublicoController.criar);

module.exports = router;
