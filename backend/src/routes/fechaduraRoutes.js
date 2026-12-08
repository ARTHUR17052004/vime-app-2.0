const express = require("express");

const router = express.Router();

const fechaduraController = require("../controllers/fechaduraController");

const authMiddleware = require("../middlewares/authMiddleware");
const permissaoMiddleware = require("../middlewares/permissaoMiddleware");

router.use(authMiddleware);

router.get("/:deviceId/info", permissaoMiddleware("fechaduras.visualizar"), fechaduraController.info);

router.get("/:deviceId/status", permissaoMiddleware("fechaduras.visualizar"), fechaduraController.status);

// Trancar: só a permissão basta (reverter uma porta destrancada pra
// trancada é sempre seguro -- mesma lógica do "ligar" do disjuntor).
router.post("/:deviceId/trancar", permissaoMiddleware("fechaduras.controlar"), fechaduraController.trancar);

// Destrancar: permissão + senha de confirmação (dá acesso físico de
// verdade a quem não mora lá -- mesma categoria do "desligar" do
// disjuntor, ver exigirConfirmacaoDestrancarFechadura no middleware).
router.post("/:deviceId/destrancar", permissaoMiddleware.exigirConfirmacaoDestrancarFechadura, fechaduraController.destrancar);

module.exports = router;
