const express = require('express');

const router = express.Router();

const solicitacaoController = require('../controllers/solicitacaoController');
const solicitacaoMensagemController = require('../controllers/solicitacaoMensagemController');

const authMiddleware = require('../middlewares/authMiddleware');
const escopoRegistro = require('../middlewares/escopoRegistro');
const { filtroSolicitacao } = require('../utils/escopoLocador');
const permissaoMiddleware = require('../middlewares/permissaoMiddleware');

router.use(authMiddleware);

router.param('id', escopoRegistro('solicitacao', filtroSolicitacao));

router.get('/', permissaoMiddleware('solicitacoes.visualizar'), solicitacaoController.listar);

// Rotas estáticas ANTES de '/:id' -- senão "configuracao-aprovador"
// seria lido como um :id de solicitação (escopoRegistro no param 'id'
// acima tentaria achar uma Solicitacao com esse "id" e daria 404).
router.get('/configuracao-aprovador', permissaoMiddleware('solicitacoes.configurar'), solicitacaoController.obterConfigAprovador);

router.put('/configuracao-aprovador', permissaoMiddleware('solicitacoes.configurar'), solicitacaoController.definirAprovador);

router.get('/:id', permissaoMiddleware('solicitacoes.visualizar'), solicitacaoController.buscarPorId);

router.post('/', permissaoMiddleware('solicitacoes.criar'), solicitacaoController.criar);

router.put('/:id', permissaoMiddleware('solicitacoes.editar'), solicitacaoController.atualizar);

router.put('/:id/aprovacao', permissaoMiddleware('solicitacoes.aprovar'), solicitacaoController.responderAprovacao);

router.delete('/:id', permissaoMiddleware('solicitacoes.excluir'), solicitacaoController.remover);

router.get('/:id/mensagens', permissaoMiddleware('solicitacoes.visualizar'), solicitacaoMensagemController.listar);

// A permissão de "classificar" (mudar status via mensagem) já é
// conferida dentro do controller -- aqui só exige poder ver/participar
// da solicitação pra mandar qualquer mensagem.
router.post('/:id/mensagens', permissaoMiddleware('solicitacoes.visualizar'), solicitacaoMensagemController.criar);

module.exports = router;