const prisma = require('../config/prisma');
const ClicksignApiV3 = require('../services/ClicksignApiV3');
const clicksignService = require('../services/clicksignService');

/*
  Contrato enviado pra assinatura (API v3, envelope) só vira "ATIVO"
  sozinho via webhook (ver clicksignController.webhook ->
  clicksignService.processarWebhook) -- se a Clicksign não conseguir
  entregar o aviso (webhook fora do ar, bloqueado por firewall,
  desconfigurado etc.), o contrato fica PENDENTE pra sempre, sem
  cobrança de aluguel nascendo, dependendo de alguém notar e sincronizar
  na mão. Pedido do usuário em 10/12/2026: não quer depender só do
  webhook.

  Esse job pergunta direto pra API da Clicksign (GET /envelopes/{id})
  pra cada contrato ainda PENDENTE com envelope enviado -- não depende
  do webhook disparar certo, só precisa que a Clicksign responda a
  consulta. Alimenta as MESMAS funções que o webhook usaria
  (confirmarContratoAssinado/confirmarContratoCancelado), então qualquer
  contrato reconhecido aqui já dispara receita/notificação/socket igual
  o webhook dispararia, sem duplicar lógica nenhuma (mesma estratégia do
  verificarAsaasJob.js/verificarBoletosBBJob.js pra pagamento).
*/
module.exports = async () => {

  const contratos = await prisma.contrato.findMany({
    where: {
      status: 'PENDENTE',
      clicksignEnvelopeId: { not: null },
    },
    omit: { arquivoDados: true },
    include: { kitnet: true, inquilino: true },
  });

  if (contratos.length === 0) return;

  console.log(`[JOB] Conferindo ${contratos.length} contrato(s) pendente(s) direto na Clicksign...`);

  let confirmados = 0;

  for (const contrato of contratos) {

    try {

      const resposta = await ClicksignApiV3.buscarEnvelope(contrato.clicksignEnvelopeId);

      // Modo mock (sem token configurado) devolve um envelope sintético
      // sem "attributes" de verdade -- nada a conferir.
      const status = resposta?.data?.attributes?.status;
      if (!status) continue;

      // Valores possíveis documentados: draft, running, canceled, closed
      // (developers.clicksign.com/reference/envelope-campos-e-regras-de-negocio).
      if (status === 'closed') {
        await clicksignService.confirmarContratoAssinado(contrato, 'JOB Clicksign');
        confirmados += 1;
      } else if (status === 'canceled') {
        await clicksignService.confirmarContratoCancelado(contrato, 'JOB Clicksign');
      }
      // "draft"/"running" -- ainda aguardando assinatura, nada a fazer.

    } catch (erro) {

      console.error(`[JOB] Erro ao consultar envelope da Clicksign do contrato ${contrato.id}:`, erro.message);

    }

  }

  console.log(`[JOB] ${confirmados} contrato(s) confirmado(s) como assinado(s) agora.`);

};
