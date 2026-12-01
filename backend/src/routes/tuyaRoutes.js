const express = require("express");

const router = express.Router();

const tuyaController = require("../controllers/tuyaController");

const authMiddleware = require("../middlewares/authMiddleware");
const permissaoMiddleware = require("../middlewares/permissaoMiddleware");

router.use(authMiddleware);

router.get("/:deviceId/info", permissaoMiddleware("disjuntores.visualizar"), tuyaController.info);

router.get("/:deviceId/status", permissaoMiddleware("disjuntores.visualizar"), tuyaController.status);

// Ligar: só a permissão basta (reverter é sempre seguro).
router.post("/:deviceId/ligar", permissaoMiddleware("disjuntores.controlar"), tuyaController.ligar);

// Desligar: permissão + senha de confirmação (ver comentário no
// middleware -- corta energia de verdade pra quem mora lá).
router.post("/:deviceId/desligar", permissaoMiddleware.exigirConfirmacaoDesligarDisjuntor, tuyaController.desligar);

module.exports = router;
