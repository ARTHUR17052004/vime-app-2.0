const express = require("express");

const router = express.Router();

const assistenteController = require("../controllers/assistenteController");

const authMiddleware = require("../middlewares/authMiddleware");
const permissaoMiddleware = require("../middlewares/permissaoMiddleware");

router.use(authMiddleware);

router.post("/chat", permissaoMiddleware("assistenteVime.usar"), assistenteController.chat);
router.get("/conversas", permissaoMiddleware("assistenteVime.usar"), assistenteController.listarConversas);
router.get("/conversas/:id", permissaoMiddleware("assistenteVime.usar"), assistenteController.buscarConversa);
router.delete("/conversas/:id", permissaoMiddleware("assistenteVime.usar"), assistenteController.excluirConversa);

module.exports = router;
