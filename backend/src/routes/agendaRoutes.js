const express = require("express");

const router = express.Router();

const agendaController = require("../controllers/agendaController");

const authMiddleware = require("../middlewares/authMiddleware");
const permissaoMiddleware = require("../middlewares/permissaoMiddleware");

router.use(authMiddleware);

router.get("/eventos", permissaoMiddleware("agenda.visualizar"), agendaController.eventos);
router.get("/notas", permissaoMiddleware("agenda.visualizar"), agendaController.listarNotas);
router.post("/notas", permissaoMiddleware("agenda.editar"), agendaController.criarNota);
router.put("/notas/:id", permissaoMiddleware("agenda.editar"), agendaController.atualizarNota);
router.delete("/notas/:id", permissaoMiddleware("agenda.editar"), agendaController.excluirNota);

module.exports = router;
