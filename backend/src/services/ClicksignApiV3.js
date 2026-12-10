const axios = require("axios");

const prisma = require("../config/prisma");

const USAR_MOCK = process.env.CLICKSIGN_MOCK === "true";

const BASE_URLS = {
  sandbox: "https://sandbox.clicksign.com/api/v3",
  producao: "https://app.clicksign.com/api/v3",
};

// Cliente da API v3 da Clicksign (Envelopes) -- usado especificamente pro
// fluxo de "gerar documento a partir de Modelo com dados" (contrato de
// locação). A integração antiga (ClicksignApi.js, API v1) continua ativa
// pra outros usos (tela de Documentos avulsos em /clicksign).
class ClicksignApiV3 {

  async obterConfig() {

    const configuracao = await prisma.configuracao.findFirst({
      orderBy: { id: "asc" },
    });

    const apiKey = configuracao?.clicksignToken || process.env.CLICKSIGN_API_KEY || "";
    const ambiente = configuracao?.clicksignAmbiente || process.env.CLICKSIGN_ENV || "sandbox";
    const templateKey = configuracao?.clicksignTemplateKey || null;
    const aditivoTemplateKey = configuracao?.clicksignAditivoTemplateKey || null;
    const verificacaoInquilino = configuracao?.clicksignVerificacaoInquilino || null;

    const baseURL = process.env.CLICKSIGN_API_V3_URL || BASE_URLS[ambiente] || BASE_URLS.sandbox;

    return { apiKey, ambiente, baseURL, templateKey, aditivoTemplateKey, verificacaoInquilino };

  }

  // O segredo do webhook (usado pra conferir o header Content-Hmac e
  // garantir que o aviso realmente veio da Clicksign) fica salvo depois
  // da primeira busca -- evita chamar a API a cada webhook recebido.
  async obterSegredoWebhook() {

    const configuracao = await prisma.configuracao.findFirst({
      orderBy: { id: "asc" },
    });

    if (configuracao?.clicksignWebhookSecret) {
      return configuracao.clicksignWebhookSecret;
    }

    try {

      const resposta = await this.request("GET", "/webhooks");
      const webhooks = resposta?.data || [];

      const webhook =
        webhooks.find((w) => w.attributes?.endpoint?.includes("/clicksign/webhook")) ||
        webhooks[0];

      const segredo = webhook?.attributes?.secret || null;

      if (segredo && configuracao) {
        await prisma.configuracao.update({
          where: { id: configuracao.id },
          data: { clicksignWebhookSecret: segredo },
        });
      }

      return segredo;

    } catch (error) {

      console.error("Erro ao buscar segredo do webhook da Clicksign:", error.message);
      return null;

    }

  }

  async request(method, endpoint, body = null) {

    const { apiKey, baseURL } = await this.obterConfig();

    if (USAR_MOCK || !apiKey) {

      // Simula um id/key plausível pra quem chama conseguir seguir o
      // fluxo normalmente em modo mock (ex: usar o id retornado na
      // próxima chamada), sem precisar de rede.
      const tipo = endpoint.split("/").pop().split("?")[0];

      return {
        success: true,
        mock: true,
        method,
        endpoint,
        body,
        data: { id: `mock-${tipo}-${Date.now()}`, type: tipo },
      };

    }

    try {

      const response = await axios({
        method,
        url: `${baseURL}${endpoint}`,
        headers: {
          Authorization: apiKey,
          "Content-Type": "application/vnd.api+json",
          Accept: "application/vnd.api+json",
        },
        data: body,
      });

      return response.data;

    } catch (error) {

      console.error("Erro Clicksign (v3):");

      if (error.response) {

        console.error(JSON.stringify(error.response.data));

        const status = error.response.status;

        const mensagem =
          error.response.data?.errors?.[0]?.detail ||
          error.response.data?.errors?.[0]?.title ||
          error.response.data?.message ||
          null;

        const erro = new Error(mensagem || "Erro ao comunicar com a Clicksign (v3).");
        erro.status = status && status < 500 ? status : 502;

        throw erro;

      }

      throw new Error(error.message || "Erro desconhecido na Clicksign (v3).");

    }

  }

  async criarEnvelope(nome) {

    const resposta = await this.request("POST", "/envelopes", {
      data: {
        type: "envelopes",
        attributes: { name: nome },
      },
    });

    return resposta?.data?.id || null;

  }

  // Gera o documento dentro do envelope a partir do Modelo cadastrado na
  // Clicksign + os dados reais do contrato (mesmos nomes de campo do
  // modelo, ver docs/modelo-contrato-clicksign.txt).
  async criarDocumentoDeModelo(envelopeId, templateKey, dados, nomeArquivo) {

    const resposta = await this.request("POST", `/envelopes/${envelopeId}/documents`, {
      data: {
        type: "documents",
        attributes: {
          template: {
            key: templateKey,
            // A API respondia "data deve ser um hash" quando isso ia como
            // string JSON (a documentação pública mostra um exemplo com
            // string, mas o servidor real exige objeto de verdade).
            data: dados,
          },
          filename: nomeArquivo,
        },
      },
    });

    return resposta?.data?.id || null;

  }

  // `telefone`, quando informado, liga a notificação por WhatsApp da
  // própria Clicksign pra esse signatário (pedido de assinatura E
  // aviso de "documento assinado por todos", confirmado contra a
  // documentação oficial v3 -- "Aceite via WhatsApp") -- só funciona
  // se o plano/complemento da conta tiver esse recurso habilitado,
  // senão a Clicksign simplesmente ignora e manda só por e-mail. A
  // Clicksign espera o telefone SEM o "55" (DDD + número, 10 ou 11
  // dígitos) -- diferente do formato que a Meta Cloud API usa.
  async adicionarSignatario(envelopeId, { nome, email, telefone }) {

    let digitos = (telefone || "").replace(/\D/g, "");

    if (digitos.length > 11 && digitos.startsWith("55")) {
      digitos = digitos.slice(2);
    }

    const attributes = { name: nome, email };

    if (digitos.length === 10 || digitos.length === 11) {
      attributes.phone_number = digitos;
      attributes.communicate_events = {
        signature_request: "whatsapp",
        document_signed: "whatsapp",
      };
    }

    const resposta = await this.request("POST", `/envelopes/${envelopeId}/signers`, {
      data: {
        type: "signers",
        attributes,
      },
    });

    return resposta?.data?.id || null;

  }

  // "Observador" (signature_watchers) é a única forma documentada de
  // alguém receber o contrato/cópia final SEM nenhum requirement --
  // nunca precisa abrir, assinar ou validar nada, só é notificado e
  // pode receber o PDF assinado no fim (ver signatário "só recebe
  // cópia" em enviarParaClicksign, pedido do usuário em 04/12/2026).
  // Diferente de um "signatário testemunha" (role "witness"), que
  // continua sendo um signer de verdade e precisa de autenticação --
  // a Clicksign exige pelo menos 1 requirement de auth por signatário
  // pra poder ativar o envelope.
  async adicionarObservador(envelopeId, { email }) {

    const resposta = await this.request("POST", `/envelopes/${envelopeId}/signature_watchers`, {
      data: {
        type: "signature_watchers",
        attributes: {
          email,
          kind: "all_steps",
          attach_documents_enabled: true,
        },
      },
    });

    return resposta?.data?.id || null;

  }

  // Cada signatário precisa de pelo menos 2 "requirements" pra poder
  // assinar: um de qualificação (papel = assinar) e um de autenticação
  // (como confirma identidade -- usamos e-mail, mesmo padrão já usado
  // na v1). `authsExtras` adiciona mais requirements de autenticação
  // além do e-mail (ex.: "official_document", "selfie") -- usado pro
  // inquilino validar com documento (ver clicksignVerificacaoInquilino
  // em Configuração), pedido do usuário em 04/12/2026. A API da
  // Clicksign não tem um único valor pra "selfie com documento" --
  // cada `auth` é seu próprio requirement (confirmado contra a
  // documentação oficial: developers.clicksign.com/docs/tipos-de-requisitos-de-autenticacao).
  async criarRequisitosAssinatura(envelopeId, documentId, signerId, papel = "sign", authsExtras = []) {

    const criarRequisito = (attributes) => this.request("POST", `/envelopes/${envelopeId}/requirements`, {
      data: {
        type: "requirements",
        attributes,
        relationships: {
          document: { data: { type: "documents", id: documentId } },
          signer: { data: { type: "signers", id: signerId } },
        },
      },
    });

    await criarRequisito({ action: "agree", role: papel });
    await criarRequisito({ action: "provide_evidence", auth: "email" });

    for (const auth of authsExtras) {
      await criarRequisito({ action: "provide_evidence", auth });
    }

  }

  async ativarEnvelope(envelopeId) {

    return this.request("PATCH", `/envelopes/${envelopeId}`, {
      data: {
        id: envelopeId,
        type: "envelopes",
        attributes: { status: "running" },
      },
    });

  }

  async enviarNotificacoes(envelopeId) {

    return this.request("POST", `/envelopes/${envelopeId}/notifications`, {
      data: {
        type: "notifications",
        // A API rejeita com "attributes deve ser informado(a)" sem essa
        // chave, mesmo que "message" seja null (usa o texto padrão da
        // Clicksign).
        attributes: { message: null },
      },
    });

  }

  async buscarEnvelope(envelopeId) {

    return this.request("GET", `/envelopes/${envelopeId}`);

  }

  // A Clicksign não tem "excluir documento" de verdade pela API --
  // cancelar o envelope é o equivalente (fecha pra sempre: ninguém
  // mais consegue assinar nem abrir o link, some da fila de pendentes
  // de quem ia assinar). Mesmo padrão PATCH de ativarEnvelope() acima.
  async cancelarEnvelope(envelopeId) {

    return this.request("PATCH", `/envelopes/${envelopeId}`, {
      data: {
        id: envelopeId,
        type: "envelopes",
        attributes: { status: "canceled" },
      },
    });

  }

  async buscarDocumento(envelopeId, documentId) {

    return this.request("GET", `/envelopes/${envelopeId}/documents/${documentId}`);

  }

  // Baixa o arquivo de verdade (com a assinatura/autenticação aplicada,
  // depois de todos assinarem). A URL que a Clicksign devolve expira em
  // pouco tempo, então busca sempre na hora.
  async baixarArquivoDocumento(envelopeId, documentId) {

    const resposta = await this.buscarDocumento(envelopeId, documentId);

    // "original" é o arquivo-fonte de ANTES da assinatura -- quando o
    // contrato nasce de um modelo (DOCX, ver criarDocumentoDeModelo),
    // "original" é o .docx cru, não um PDF (o navegador tentava abrir
    // isso como PDF e dava "Falha ao carregar documento PDF" -- bug
    // relatado em 27/11/2026, contrato da ERIKA LIMA DE ALENCAR). O que
    // queremos pra "Baixar PDF" é sempre o resultado FINAL assinado
    // ("signed"), que a Clicksign já entrega em PDF de verdade,
    // independente do formato original. Só cai pro "original" se por
    // algum motivo a Clicksign não mandar o "signed" (documento ainda
    // não fechado, por exemplo).
    const url = resposta?.data?.links?.files?.signed || resposta?.data?.links?.files?.original;

    if (!url) {
      throw new Error("A Clicksign não retornou um link de download para esse documento.");
    }

    const download = await axios.get(url, { responseType: "arraybuffer" });

    return Buffer.from(download.data);

  }

}

module.exports = new ClicksignApiV3();
