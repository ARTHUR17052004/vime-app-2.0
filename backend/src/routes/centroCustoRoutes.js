const express = require("express");

const router = express.Router();

const centroCustoController = require("../controllers/centroCustoController");
const authMiddleware = require("../middlewares/authMiddleware");
const permissaoMiddleware = require("../middlewares/permissaoMiddleware");
const { apenasIrrestrito } = require("../middlewares/restricoes");

router.use(authMiddleware);

// Não é por locador -- centro de custo é uma classificação contábil
// do sistema inteiro (mesmo padrão de Feriados).
router.get("/", permissaoMiddleware('centrosCusto.visualizar'), centroCustoController.listar);

router.post("/", apenasIrrestrito, permissaoMiddleware('centrosCusto.editar'), centroCustoController.criar);

router.put("/:id", apenasIrrestrito, permissaoMiddleware('centrosCusto.editar'), centroCustoController.atualizar);

router.delete("/:id", apenasIrrestrito, permissaoMiddleware('centrosCusto.editar'), centroCustoController.remover);

module.exports = router;
