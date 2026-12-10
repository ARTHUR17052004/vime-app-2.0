const express = require("express");

const router = express.Router();

const serasaController = require("../controllers/serasaController");
const authMiddleware = require("../middlewares/authMiddleware");
const permissaoMiddleware = require("../middlewares/permissaoMiddleware");
const { apenasIrrestrito } = require("../middlewares/restricoes");

router.use(authMiddleware);

router.get("/config", permissaoMiddleware('serasa.visualizar'), serasaController.obterConfiguracao);

// Não é por locador (é o parceiro/provedor usado pelo sistema inteiro)
// -- mesmo critério de Feriados/Configurações: só quem administra o
// sistema inteiro mexe aqui.
router.put("/config", apenasIrrestrito, permissaoMiddleware('serasa.editar'), serasaController.atualizarConfiguracao);

router.get("/historico", permissaoMiddleware('serasa.visualizar'), serasaController.historico);
router.get("/candidatos", permissaoMiddleware('serasa.visualizar'), serasaController.candidatos);

module.exports = router;
