const express = require("express");

const router = express.Router();

const { gerarBoletoBBPdfBuffer } = require("../services/boletoPdfService");

// SEM authMiddleware de propósito: a Meta precisa buscar esse PDF
// direto dos servidores dela pra anexar no WhatsApp, sem token de
// sessão nenhum -- só o id da receita (UUID, não adivinhável) protege.
router.get("/:id.pdf", async (req, res) => {

  try {

    const buffer = await gerarBoletoBBPdfBuffer(req.params.id);

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", "inline; filename=boleto.pdf");
    res.send(buffer);

  } catch (erro) {

    console.error("[boleto-publico] Falha ao gerar PDF:", erro.message);
    res.status(404).send("Boleto não encontrado.");

  }

});

module.exports = router;
