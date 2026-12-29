const express = require("express");

const router = express.Router();

const tuyaController = require("../controllers/tuyaController");
const disjuntorPendenteController = require("../controllers/disjuntorPendenteController");

const authMiddleware = require("../middlewares/authMiddleware");
const permissaoMiddleware = require("../middlewares/permissaoMiddleware");

router.use(authMiddleware);

// Fila de disjuntores já linkados na Tuya mas ainda sem kitnet -- ver
// disjuntorPendenteService.js. Rotas estáticas ANTES de "/:deviceId/..."
// pra nunca serem interpretadas como um deviceId literal "pendentes".
router.get("/pendentes", permissaoMiddleware("disjuntores.gerenciar"), disjuntorPendenteController.listar);
router.post("/pendentes", permissaoMiddleware("disjuntores.gerenciar"), disjuntorPendenteController.cadastrar);
router.delete("/pendentes/:id", permissaoMiddleware("disjuntores.gerenciar"), disjuntorPendenteController.remover);

router.get("/:deviceId/info", permissaoMiddleware("disjuntores.visualizar"), tuyaController.info);

router.get("/:deviceId/status", permissaoMiddleware("disjuntores.visualizar"), tuyaController.status);

// Ligar: só a permissão basta (reverter é sempre seguro).
router.post("/:deviceId/ligar", permissaoMiddleware("disjuntores.controlar"), tuyaController.ligar);

// Desligar: permissão + senha de confirmação (ver comentário no
// middleware -- corta energia de verdade pra quem mora lá).
router.post("/:deviceId/desligar", permissaoMiddleware.exigirConfirmacaoDesligarDisjuntor, tuyaController.desligar);

module.exports = router;
