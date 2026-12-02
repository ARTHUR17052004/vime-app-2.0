const express = require("express");

const router = express.Router();

const energiaController = require("../controllers/energiaController");

const authMiddleware = require("../middlewares/authMiddleware");
const permissaoMiddleware = require("../middlewares/permissaoMiddleware");

router.use(authMiddleware);

// Mesma permissão "disjuntores" já usada pelo /tuya (ver tuyaRoutes.js)
// -- a Rede de Energia é só a evolução dessa mesma ferramenta, não um
// módulo novo. Ligar/desligar/editar os campos da kitnet continuam
// cobertos pelas rotas que já existem (/tuya/:deviceId/..., PUT
// /kitnets/:id) -- aqui é só a listagem agregada de todas as kitnets.
router.get("/rede", permissaoMiddleware("disjuntores.visualizar"), energiaController.listarRede);

router.get("/kitnets/:kitnetId", permissaoMiddleware("disjuntores.visualizar"), energiaController.statusDaKitnet);

module.exports = router;
