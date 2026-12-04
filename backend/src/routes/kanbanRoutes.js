const express = require("express");

const router = express.Router();

const kanbanController = require("../controllers/kanbanController");

const authMiddleware = require("../middlewares/authMiddleware");
const permissaoMiddleware = require("../middlewares/permissaoMiddleware");

router.use(authMiddleware);

const verVisualizar = permissaoMiddleware("kanban.visualizar");
const verEditar = permissaoMiddleware("kanban.editar");

router.get("/quadro", verVisualizar, kanbanController.quadro);

router.post("/listas", verEditar, kanbanController.criarLista);
router.put("/listas/reordenar", verEditar, kanbanController.reordenarListas);
router.put("/listas/:id", verEditar, kanbanController.atualizarLista);
router.post("/listas/:id/arquivar", verEditar, kanbanController.arquivarLista);
router.post("/listas/:id/copiar", verEditar, kanbanController.copiarLista);

router.post("/listas/:listaId/cartoes", verEditar, kanbanController.criarCartao);
router.get("/cartoes/:id", verVisualizar, kanbanController.obterCartao);
router.put("/cartoes/:id", verEditar, kanbanController.atualizarCartao);
router.put("/cartoes/:id/mover", verEditar, kanbanController.moverCartao);
router.post("/cartoes/:id/arquivar", verEditar, kanbanController.arquivarCartao);

router.get("/etiquetas", verVisualizar, kanbanController.listarEtiquetas);
router.post("/etiquetas", verEditar, kanbanController.criarEtiqueta);
router.put("/etiquetas/:id", verEditar, kanbanController.atualizarEtiqueta);
router.delete("/etiquetas/:id", verEditar, kanbanController.excluirEtiqueta);
router.post("/cartoes/:id/etiquetas/:etiquetaId", verEditar, kanbanController.alternarEtiquetaCartao);

router.post("/cartoes/:id/checklists", verEditar, kanbanController.criarChecklist);
router.delete("/checklists/:id", verEditar, kanbanController.excluirChecklist);
router.post("/checklists/:id/itens", verEditar, kanbanController.criarItemChecklist);
router.put("/checklist-itens/:id", verEditar, kanbanController.atualizarItemChecklist);
router.delete("/checklist-itens/:id", verEditar, kanbanController.excluirItemChecklist);

module.exports = router;
