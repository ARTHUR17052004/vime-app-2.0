const express = require("express");

const router = express.Router();

const fechaduraController = require("../controllers/fechaduraController");

const authMiddleware = require("../middlewares/authMiddleware");
const permissaoMiddleware = require("../middlewares/permissaoMiddleware");

router.use(authMiddleware);

// Lista as kitnets com fechadura conectada -- usado pela tela
// /fechaduras (cards Total/Online/Offline/Bateria baixa + lista).
router.get("/rede", permissaoMiddleware("fechaduras.visualizar"), fechaduraController.listarRede);

// Status da fechadura de UMA kitnet específica (acha o Device ID
// sozinho) -- usado pelo atalho "Fechadura" no menu da kitnet, mesmo
// padrão de /energia/kitnets/:kitnetId.
router.get("/kitnets/:kitnetId", permissaoMiddleware("fechaduras.visualizar"), fechaduraController.statusDaKitnet);

router.get("/:deviceId/info", permissaoMiddleware("fechaduras.visualizar"), fechaduraController.info);

router.get("/:deviceId/status", permissaoMiddleware("fechaduras.visualizar"), fechaduraController.status);

// Trancar: só a permissão basta (reverter uma porta destrancada pra
// trancada é sempre seguro -- mesma lógica do "ligar" do disjuntor).
router.post("/:deviceId/trancar", permissaoMiddleware("fechaduras.controlar"), fechaduraController.trancar);

// Destrancar: permissão + senha de confirmação (dá acesso físico de
// verdade a quem não mora lá -- mesma categoria do "desligar" do
// disjuntor, ver exigirConfirmacaoDestrancarFechadura no middleware).
router.post("/:deviceId/destrancar", permissaoMiddleware.exigirConfirmacaoDestrancarFechadura, fechaduraController.destrancar);

// Gerenciador de digitais/senhas/cartões cadastrados na fechadura --
// listar só pede permissão de visualizar, excluir pede senha (ver
// exigirConfirmacaoExcluirCredencialFechadura no middleware).
router.get("/:deviceId/credenciais", permissaoMiddleware("fechaduras.visualizar"), fechaduraController.credenciais);

router.delete(
  "/:deviceId/credenciais",
  permissaoMiddleware.exigirConfirmacaoExcluirCredencialFechadura,
  fechaduraController.excluirCredencial
);

// Marcar/desmarcar "isso é a senha/digital do administrador" -- só
// esconde da aba Usuários, não mexe em nada físico, por isso só pede
// permissão (sem senha, ver exigirConfirmacaoExcluirCredencialFechadura
// acima pra comparar com uma ação de verdade sensível).
router.patch(
  "/:deviceId/credenciais/admin",
  permissaoMiddleware("fechaduras.controlar"),
  fechaduraController.marcarAdmin
);

// Histórico de acessos (destravamentos + alarmes) -- aba "Acessos" da
// tela da kitnet.
router.get("/:deviceId/acessos", permissaoMiddleware("fechaduras.visualizar"), fechaduraController.acessos);

// Bloquear/liberar o acesso de um usuário (digital/senha de inquilino)
// sem excluir a credencial -- bloquear só pede permissão (reversível,
// seguro), liberar pede senha (dá acesso físico de volta, ver
// exigirConfirmacaoLiberarCredencialFechadura no middleware).
router.patch(
  "/:deviceId/credenciais/bloqueio",
  permissaoMiddleware.exigirConfirmacaoLiberarCredencialFechadura,
  fechaduraController.alterarBloqueioUsuario
);

module.exports = router;
