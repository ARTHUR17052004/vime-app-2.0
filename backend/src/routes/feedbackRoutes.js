const express = require('express');

const router = express.Router();

const feedbackController = require('../controllers/feedbackController');

const authMiddleware = require('../middlewares/authMiddleware');
const permissaoMiddleware = require('../middlewares/permissaoMiddleware');
const { exigirConfirmacaoExclusaoFeedback } = require('../middlewares/permissaoMiddleware');

router.use(authMiddleware);

router.get('/', permissaoMiddleware('feedbacks.visualizar'), feedbackController.listar);

router.put('/:id/status', permissaoMiddleware('feedbacks.triagem'), feedbackController.atualizarStatus);

router.delete('/:id', permissaoMiddleware('feedbacks.excluir'), exigirConfirmacaoExclusaoFeedback, feedbackController.remover);

router.get('/kitnets/:id/qrcode', permissaoMiddleware('feedbacks.qrcode'), feedbackController.gerarQrCode);

module.exports = router;
