const prisma = require('../config/prisma');
const AsaasApi = require('./AsaasApi');
const contaPagamentoService = require('./contaPagamentoService');
const notificacaoService = require('./notificacaoService');
const whatsappAutomacaoService = require('./whatsappAutomacaoService');
const { daReceita: locadorDaReceita } = require('../utils/locadorDeRegistro');

/*
  Emissão automática de Nota Fiscal (NFS-e) via Asaas, ligada à
  confirmação de pagamento (ver asaasService.js, case PAYMENT_CONFIRMED
  /PAYMENT_RECEIVED). Só funciona pra locadores com
  Locador.emiteNotaFiscalAutomatica=true (só a ARA por enquanto -- ela
  já tem o cadastro fiscal registrado na Asaas: certificado,
  inscrição municipal, regime, tudo confirmado com a contadora em
  22/12/2026) e cobranças pagas via Asaas (precisa de
  asaasPaymentId/asaasCustomerId pra referenciar a nota).

  Fluxo real na Asaas é assíncrono: POST /invoices só AGENDA a nota --
  ela só é considerada emitida de verdade quando chega o status
  AUTHORIZED (webhook INVOICE_AUTHORIZED, tratado em processarWebhook
  abaixo), minutos depois do agendamento. Por isso a emissão aqui
  nunca espera por isso -- só dispara e segue, igual o WhatsApp de
  "pagamento confirmado" (que continua imediato, sem depender da
  nota).
*/

// Serviço municipal de Goiânia pra "aluguel de imóvel próprio" --
// achado em /fiscalInfo/services em 22/12/2026 (não existe código
// exato "aluguel", esse é o que bate com a atividade real da ARA:
// administrar/alugar os próprios imóveis). issTax 0, bate com o que a
// contadora confirmou (sem ISS sobre aluguel de imóvel próprio).
const MUNICIPAL_SERVICE_ID = '115822';
const MUNICIPAL_SERVICE_NAME = 'Administração de imóveis por conta própria';

function dataEfetivaHoje() {
  return new Date().toISOString().slice(0, 10);
}

// Mesma ideia de resolverLocadorId/resolverKitnetId em
// gatewayPagamentoService.js, copiadas aqui (não importadas de lá) de
// propósito -- gatewayPagamentoService já importa asaasService, e
// asaasService importa este arquivo (pra disparar a emissão ao
// confirmar pagamento), então importar gatewayPagamentoService daqui
// criaria uma dependência circular entre os três.
function resolverLocadorId(receita) {
  return (
    receita.locadorId ||
    receita.contrato?.locadorId ||
    receita.inquilino?.kitnet?.unidade?.locadorId ||
    null
  );
}

function resolverKitnetId(receita) {
  return receita.contrato?.kitnetId || receita.inquilino?.kitnetId || null;
}

async function resolverOverride(receita, locadorId) {

  const kitnetId = resolverKitnetId(receita);
  const conta = await contaPagamentoService.resolverParaKitnet(kitnetId, locadorId);

  if (!conta || conta.provider !== 'ASAAS') return null;

  const cred = conta.credenciais || {};

  if (!cred.apiKey) return null;

  return { apiKey: cred.apiKey, walletId: cred.walletId || undefined };

}

async function emitirParaReceita(receitaId) {

  const receita = await prisma.receita.findUnique({
    where: { id: receitaId },
    include: {
      contrato: { include: { inquilino: true, unidade: true } },
      inquilino: { include: { kitnet: { include: { unidade: true } } } },
    },
  });

  if (!receita) return;

  // Idempotente -- já agendada/emitida, nunca duplica (o webhook de
  // pagamento pode chegar mais de uma vez pro mesmo PAGAMENTO, ex.:
  // CONFIRMED e depois RECEIVED).
  if (receita.notaFiscalId) return;

  if (receita.gatewayProvider !== 'ASAAS' || !receita.asaasPaymentId) return;

  const locadorId = resolverLocadorId(receita);

  if (!locadorId) return;

  const locador = await prisma.locador.findUnique({ where: { id: locadorId } });

  if (!locador?.emiteNotaFiscalAutomatica) return;

  const override = await resolverOverride(receita, locadorId);

  if (!override) return;

  // A prefeitura exige endereço completo do cliente pra emitir a nota
  // -- os clientes da Asaas foram criados só com nome/e-mail/telefone
  // (endereço nunca era preciso pra cobrar boleto/Pix), então a
  // emissão falha com "Endereço do cliente incompleto" até isso ser
  // preenchido (achado real em 22/12/2026, testando com a receita da
  // Gilmara). Usa o endereço da própria Unidade alugada -- é o
  // endereço certo pra essa nota mesmo (local do serviço/imóvel), e já
  // vem completo e atualizado no cadastro de Residências.
  const unidade = receita.contrato?.unidade || receita.inquilino?.kitnet?.unidade || null;

  if (receita.asaasCustomerId && unidade?.cep && unidade?.logradouro) {

    try {

      await AsaasApi.atualizarCliente(
        receita.asaasCustomerId,
        {
          postalCode: unidade.cep.replace(/\D/g, ''),
          address: unidade.logradouro,
          addressNumber: unidade.numero || 'S/N',
          complement: unidade.complemento || undefined,
          province: unidade.bairro || undefined,
        },
        override
      );

    } catch (erroEndereco) {

      // Não trava a emissão por causa disso -- se o endereço já
      // estiver certo ou a atualização falhar por outro motivo, deixa
      // o POST /invoices abaixo tentar mesmo assim (e cair no catch de
      // fora, com o erro de verdade da Asaas, se continuar faltando).
      console.warn('[NotaFiscal] Falha ao atualizar endereço do cliente:', erroEndereco.message);

    }

  }

  const payload = {
    customer: receita.asaasCustomerId || undefined,
    payment: receita.asaasPaymentId,
    value: receita.valor,
    deductions: 0,
    effectiveDate: dataEfetivaHoje(),
    municipalServiceId: MUNICIPAL_SERVICE_ID,
    municipalServiceName: MUNICIPAL_SERVICE_NAME,
    serviceDescription: `Locação de imóvel -- ${receita.descricao}`,
    observations: `Referente à receita ${receita.id} (${receita.descricao}).`,
    externalReference: receita.id,
    // Sem retenção na fonte nenhuma -- aluguel residencial pra pessoa
    // física, confirmado com a contadora (Ana Lídia, 22/12/2026) que
    // não há ISS a recolher sobre aluguel de imóvel próprio, nem
    // retenção de PIS/COFINS/CSLL/INSS/IR de um inquilino PF. Por isso
    // `pis`/`cofins`/`csll` abaixo (retenção) ficam em 0 -- são campos
    // diferentes de `operationPis`/`operationCofins` (alíquota da
    // OPERAÇÃO, regime cumulativo da própria ARA, nada a ver com
    // retenção do inquilino). pisCofinsTaxStatus=STANDARD_TAXABLE_
    // OPERATION (CST 01, Operação Tributável com Alíquota Básica) é
    // obrigatório pra conta fora do Simples Nacional (ARA é Lucro
    // Presumido) -- confirmado pela Ana Lídia em 28/12/2026, que também
    // confirmou os percentuais de operação: 0,65% PIS e 3% COFINS
    // (28/12/2026).
    taxes: {
      retainIss: false,
      iss: 0,
      pis: 0,
      cofins: 0,
      csll: 0,
      inss: 0,
      ir: 0,
      pisCofinsTaxStatus: 'STANDARD_TAXABLE_OPERATION',
      operationPis: 0.65,
      operationCofins: 3,
    },
  };

  try {

    const resultado = await AsaasApi.request('POST', '/invoices', payload, override);

    await prisma.receita.update({
      where: { id: receita.id },
      data: {
        notaFiscalId: resultado.id,
        notaFiscalStatus: resultado.status || 'SCHEDULED',
      },
    });

  } catch (error) {

    console.error('[NotaFiscal] Falha ao agendar nota fiscal:', error.message);

    await prisma.receita.update({
      where: { id: receita.id },
      data: { notaFiscalStatus: 'ERRO_AGENDAMENTO', notaFiscalErro: error.message },
    });

    await notificacaoService.criar({
      origem: 'ASAAS',
      titulo: `Falha ao agendar nota fiscal: ${receita.descricao}`,
      mensagem: `Receita "${receita.descricao}" (R$ ${receita.valor}) -- erro ao agendar nota fiscal na Asaas: ${error.message}`,
      link: '/asaas-transacoes',
      locadorId,
    });

  }

}

// Webhook de nota fiscal da Asaas -- vem em evento.invoice (não
// evento.payment, que é só pro webhook de pagamento). Entrega "at
// least once" (a própria Asaas documenta isso): AUTHORIZED pode
// chegar mais de uma vez pro mesmo pagamento, por isso o controle de
// notaFiscalEnviadaWhatsappEm abaixo.
async function processarWebhook(evento) {

  const invoice = evento.invoice;

  if (!invoice) {
    return { success: false, mensagem: 'Nota fiscal não informada.' };
  }

  const receita = await prisma.receita.findFirst({
    where: {
      OR: [
        { notaFiscalId: invoice.id },
        ...(invoice.externalReference ? [{ id: invoice.externalReference }] : []),
      ],
    },
    include: {
      inquilino: true,
      contrato: { include: { inquilino: true } },
    },
  });

  if (!receita) {
    return { success: false, mensagem: 'Receita não encontrada para essa nota fiscal.' };
  }

  const inquilino = receita.inquilino || receita.contrato?.inquilino;

  if (invoice.status === 'AUTHORIZED') {

    const atualizada = await prisma.receita.update({
      where: { id: receita.id },
      data: {
        notaFiscalId: invoice.id,
        notaFiscalStatus: 'AUTHORIZED',
        notaFiscalPdfUrl: invoice.pdfUrl || null,
        notaFiscalXmlUrl: invoice.xmlUrl || null,
        notaFiscalNumero: invoice.number || null,
        notaFiscalErro: null,
      },
    });

    if (!receita.notaFiscalEnviadaWhatsappEm && inquilino) {

      await prisma.receita.update({
        where: { id: receita.id },
        data: { notaFiscalEnviadaWhatsappEm: new Date() },
      });

      whatsappAutomacaoService
        .notificarNotaFiscalEmitida(atualizada, inquilino)
        .catch((erro) => console.error('[WhatsApp] nota_fiscal_emitida:', erro.message));

    }

  } else if (invoice.status === 'ERROR') {

    await prisma.receita.update({
      where: { id: receita.id },
      data: {
        notaFiscalStatus: 'ERROR',
        notaFiscalErro: invoice.statusDescription || 'Erro ao emitir nota fiscal na Asaas.',
      },
    });

    // Erro é pra equipe resolver (sino), nunca vira mensagem pro
    // inquilino -- ele já recebeu a confirmação de pagamento normal.
    await notificacaoService.criar({
      origem: 'ASAAS',
      titulo: `Falha ao emitir nota fiscal: ${receita.descricao}`,
      mensagem: `A nota fiscal da receita "${receita.descricao}" (R$ ${receita.valor}) voltou com erro na Asaas: ${invoice.statusDescription || 'sem detalhe informado.'}`,
      link: '/asaas-transacoes',
      locadorId: await locadorDaReceita(receita.id),
    });

  } else {

    // CREATED / UPDATED / SYNCHRONIZED / CANCELED / etc -- só
    // acompanha o status, sem ação extra.
    await prisma.receita.update({
      where: { id: receita.id },
      data: { notaFiscalStatus: invoice.status || null },
    });

  }

  return { success: true };

}

module.exports = {
  emitirParaReceita,
  processarWebhook,
};
