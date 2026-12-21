const express = require('express');

const router = express.Router();

const contratoController = require('../controllers/contratoController');

const authMiddleware = require('../middlewares/authMiddleware');
const permissaoMiddleware = require('../middlewares/permissaoMiddleware');
const { temPermissao, exigirConfirmacaoTerminoAntecipado, exigirConfirmacaoEdicaoVencimentoContrato, exigirConfirmacaoAditivo, exigirConfirmacaoReativarContrato } = permissaoMiddleware;
const prisma = require('../config/prisma');

router.use(authMiddleware);

// Excluir ou encerrar manualmente ANTES do dataFim é quebra de contrato
// e vira um encerrar de verdade em vez da exclusão (ver
// permissaoMiddleware.exigirConfirmacaoTerminoAntecipado) -- o próprio
// contrato já tem a data, sem precisar ir atrás de mais nada.
const obterContratoDoContrato = async (req) => {
  return prisma.contrato.findUnique({
    where: { id: req.params.id },
    select: { id: true, dataFim: true },
  });
};

// Contrato (assinado pela Clicksign) e Arquivo de Contratos (cadastrado na
// mão, já existia em papel) são o mesmo model/tabela por baixo -- pra dar
// pra liberar um sem liberar o outro, toda rota compartilhada aceita
// qualquer uma das duas permissões, nunca só "contratos.*".
const podeContrato = (acao) => async (req, res, next) => {

  if (!req.usuario) {
    return res.status(401).json({ success: false, message: 'Usuário não autenticado.' });
  }

  const permitido =
    (await temPermissao(req.usuario, `contratos.${acao}`)) ||
    (await temPermissao(req.usuario, `arquivoContratos.${acao}`));

  if (!permitido) {
    return res.status(403).json({ success: false, message: 'Você não tem permissão para realizar esta ação.' });
  }

  return next();

};

// Anexar o arquivo acontece tanto na hora de criar (quem tem só
// "criar" já precisa anexar o arquivo ali mesmo, no fluxo de "Adicionar
// Contrato") quanto depois, editando -- então aceita qualquer uma das
// duas ações, não só "editar", além das duas permissões acima.
const podeAnexarArquivo = async (req, res, next) => {

  if (!req.usuario) {
    return res.status(401).json({ success: false, message: 'Usuário não autenticado.' });
  }

  const chaves = ['contratos.criar', 'contratos.editar', 'arquivoContratos.criar', 'arquivoContratos.editar'];
  const resultados = await Promise.all(chaves.map((chave) => temPermissao(req.usuario, chave)));

  if (!resultados.some(Boolean)) {
    return res.status(403).json({ success: false, message: 'Você não tem permissão para realizar esta ação.' });
  }

  return next();

};

router.get('/', podeContrato('visualizar'), contratoController.listar);

router.get('/:id', podeContrato('visualizar'), contratoController.buscarPorId);

router.get('/:id/pdf', podeContrato('visualizar'), contratoController.baixarPdf);

// Arquivo do contrato "Adicionar Contrato" (upload/download/remoção do
// PDF/scan real -- diferente do /pdf acima, que é o template gerado pelo VIME).
router.get('/:id/arquivo', podeContrato('visualizar'), contratoController.baixarArquivo);
router.post('/:id/arquivo', podeAnexarArquivo, contratoController.uploadArquivo);
router.delete('/:id/arquivo', podeContrato('editar'), contratoController.removerArquivo);

router.post('/', podeContrato('criar'), contratoController.criar);

router.put(
  '/:id',
  podeContrato('editar'),
  exigirConfirmacaoEdicaoVencimentoContrato,
  contratoController.atualizar
);

router.delete(
  '/:id',
  podeContrato('excluir'),
  exigirConfirmacaoTerminoAntecipado(obterContratoDoContrato, { permitirCorrecaoCadastro: true }),
  contratoController.remover
);

router.patch(
  '/:id/encerrar',
  podeContrato('editar'),
  exigirConfirmacaoTerminoAntecipado(obterContratoDoContrato, { permitirFimNormal: true }),
  contratoController.encerrar
);

// Reverso do encerrar -- reocupa kitnet, reativa inquilino e restaura
// status/dataFim de antes (ver contratoService.reativar). Pedido do
// usuário em 21/12/2026.
router.patch(
  '/:id/reativar',
  podeContrato('editar'),
  exigirConfirmacaoReativarContrato,
  contratoController.reativar
);

// Caminho dedicado só pro Dia de Vencimento (ver contratoController.
// ajustarVencimento) -- criado em 30/11/2026 porque "Editar Contrato"
// normal estava falhando sem deixar rastro nenhum. Passa pela mesma
// trava de senha, só não entra em todo o resto da validação do form.
router.patch(
  '/:id/vencimento',
  podeContrato('editar'),
  exigirConfirmacaoEdicaoVencimentoContrato,
  contratoController.ajustarVencimento
);

// Envio pra assinatura é ação do próprio Contrato (finaliza o
// documento), não do módulo "Clicksign" (que cobre a área de
// integração/documentos avulsos) -- fica sob a permissão de Contratos.
router.post('/:id/enviar-clicksign', permissaoMiddleware('contratos.editar'), contratoController.enviarClicksign);

// Aditivo de valor (botão manual, pedido do usuário em 10/12/2026) --
// mesma trava de senha dos outros caminhos sensíveis desse arquivo.
router.get('/:id/aditivos', podeContrato('visualizar'), contratoController.listarAditivos);
router.post(
  '/:id/aditivo',
  permissaoMiddleware('contratos.editar'),
  exigirConfirmacaoAditivo,
  contratoController.gerarAditivo
);

module.exports = router;