const prisma = require("../config/prisma");
const metaWhatsappService = require("./metaWhatsappService");
const { getIO } = require("../socket");
const { paraChave: normalizarTelefone } = require("../utils/telefoneWhatsapp");
const { doInquilino: locadorDoInquilino } = require("../utils/locadorDeRegistro");

/*
  Disparos automáticos de WhatsApp ligados ao ciclo de vida da cobrança:
  nova cobrança (ao enviar ao banco), lembrete de vencimento, cobrança
  vencida e pagamento confirmado.

  Cada função aqui:
  1. Resolve o telefone do inquilino (não dispara nada sem telefone).
  2. Garante que existe um WhatsappContato ligado a esse inquilino (pra
     aparecer com nome certo na tela de WhatsApp, e não só o número cru).
  3. Manda o modelo (template) aprovado pela Meta via metaWhatsappService.
  4. Registra a mensagem enviada na conversa, igual uma mensagem manual
     -- assim o envio automático também aparece no histórico da tela.

  Nomes dos modelos e ordem das variáveis do corpo são os criados no
  Gerenciador do WhatsApp (Meta): {{1}} nome do inquilino, {{2}} valor,
  {{3}} data (vencimento ou pagamento, dependendo do modelo).
*/

function formatarMoeda(valor) {
  return Number(valor || 0).toFixed(2).replace(".", ",");
}

function formatarData(data) {
  return data ? new Date(data).toLocaleDateString("pt-BR", { timeZone: "UTC" }) : "-";
}

/* ==========================================
   CONTATO + CONVERSA
========================================== */

async function obterOuCriarConversa(inquilino) {

  const telefoneDigitos = normalizarTelefone(inquilino.telefone);

  if (!telefoneDigitos) return null;

  let contato = await prisma.whatsappContato.findUnique({
    where: { telefone: telefoneDigitos },
  });

  if (!contato) {

    contato = await prisma.whatsappContato.create({
      data: {
        telefone: telefoneDigitos,
        nome: inquilino.nome,
        inquilinoId: inquilino.id,
      },
    });

  } else if (!contato.inquilinoId || contato.nome === contato.telefone) {

    // Contato já existia (ex: criado a partir de uma mensagem recebida
    // antes de sabermos quem era) -- agora que sabemos o inquilino,
    // completa o vínculo e corrige o nome exibido.
    contato = await prisma.whatsappContato.update({
      where: { id: contato.id },
      data: {
        inquilinoId: contato.inquilinoId || inquilino.id,
        nome: contato.nome === contato.telefone ? inquilino.nome : contato.nome,
      },
    });

  }

  let conversa = await prisma.whatsappConversa.findFirst({
    where: { contatoId: contato.id },
  });

  if (!conversa) {
    conversa = await prisma.whatsappConversa.create({
      data: { contatoId: contato.id },
    });
  }

  return conversa;

}

async function registrarMensagemEnviada(conversa, texto, { mensagemIdMeta, status = "enviada", erroDetalhe } = {}) {

  await prisma.whatsappMensagem.create({
    data: {
      conversaId: conversa.id,
      texto,
      tipo: "enviada",
      status,
      mensagemIdMeta: mensagemIdMeta || null,
      erroDetalhe: erroDetalhe || null,
    },
  });

  await prisma.whatsappConversa.update({
    where: { id: conversa.id },
    data: {
      ultimaMensagem: texto,
      ultimaData: new Date(),
    },
  });

  const io = getIO();

  if (io) {

    const conversas = await require("./whatsappService").conversas();

    io.emit("whatsapp:update", conversas);

  }

}

/* ==========================================
   ENVIO GENÉRICO DE MODELO
========================================== */

// Erros da Meta relacionados ao MODELO em si (não existe, não aprovado
// ainda, idioma errado etc) -- só nesses casos vale tentar a mensagem
// livre como alternativa. Um erro de outro tipo (token inválido,
// número mal formatado...) não seria resolvido por essa troca.
function erroEhDeModelo(mensagem) {
  const m = (mensagem || "").toLowerCase();
  return m.includes("template") || m.includes("modelo");
}

// Nunca deixa uma falha de WhatsApp derrubar o fluxo que chamou (enviar
// cobrança, marcar pagamento, etc) -- só loga e segue.
async function enviarTemplateParaInquilino({ inquilino, nomeModelo, parametros, documentoUrl, resumoParaHistorico, textoFallback }) {

  try {

    // Chave-mestra em Configuração: desligada, nenhum dos 4 avisos
    // automáticos de cobrança dispara (nova cobrança, lembrete,
    // vencida, pagamento confirmado) -- chat manual e assistente de IA
    // continuam funcionando normalmente, só esses 4 ficam quietos.
    const configuracao = await prisma.configuracaoWhatsapp.findFirst();

    if (configuracao && configuracao.avisosCobrancaAtivos === false) {
      console.warn(`[WhatsApp] ${nomeModelo}: avisos automáticos de cobrança desativados, não enviado.`);
      return { success: false, mensagem: "Avisos automáticos de cobrança estão desativados nas configurações do WhatsApp." };
    }

    if (!inquilino?.telefone) {
      console.warn(`[WhatsApp] ${nomeModelo}: inquilino sem telefone cadastrado, não enviado.`);
      return { success: false, mensagem: "Inquilino sem telefone cadastrado." };
    }

    const conversa = await obterOuCriarConversa(inquilino);

    if (!conversa) {
      return { success: false, mensagem: "Telefone inválido." };
    }

    // ID que a Meta devolve pra mensagem de verdade que foi pro ar --
    // é a chave que o webhook de status (enviada/entregue/lida/falhou)
    // usa pra achar essa linha de volta e atualizar.
    let mensagemIdMeta = null;

    try {

      let resultado;

      try {

        resultado = await metaWhatsappService.enviarTemplate(
          inquilino.telefone,
          nomeModelo,
          parametros,
          documentoUrl
        );

      } catch (erroComAnexo) {

        // Se o modelo aprovado na Meta não tiver cabeçalho de
        // documento (ou o próprio anexo falhar por qualquer motivo),
        // não pode travar a cobrança inteira por causa disso -- tenta
        // de novo sem o anexo antes de desistir do modelo. Só repete
        // quando realmente tinha anexo pra tirar; sem isso, segue pro
        // catch de fora igual sempre foi.
        if (!documentoUrl) throw erroComAnexo;

        console.warn(`[WhatsApp] Modelo "${nomeModelo}" com anexo falhou (${erroComAnexo.message}) -- tentando sem o anexo.`);

        resultado = await metaWhatsappService.enviarTemplate(
          inquilino.telefone,
          nomeModelo,
          parametros,
          null
        );

      }

      mensagemIdMeta = resultado?.messages?.[0]?.id || null;

    } catch (erroTemplate) {

      // Modelo ainda não aprovado (ou não existe) -- tenta mensagem
      // livre como alternativa. Só funciona se o inquilino escreveu
      // pra gente nas últimas 24h (janela de atendimento da própria
      // Meta); se não, a Meta recusa e cai no catch de fora, sem
      // travar o fluxo de qualquer forma.
      if (!erroEhDeModelo(erroTemplate.message)) throw erroTemplate;

      console.warn(`[WhatsApp] Modelo "${nomeModelo}" indisponível (${erroTemplate.message}) -- tentando mensagem livre como alternativa.`);

      const resultadoFallback = await metaWhatsappService.enviarMensagem(inquilino.telefone, textoFallback || resumoParaHistorico);

      mensagemIdMeta = resultadoFallback?.messages?.[0]?.id || null;

      if (documentoUrl) {
        await metaWhatsappService.enviarDocumento(inquilino.telefone, documentoUrl, "Boleto para pagamento.");
      }

    }

    await registrarMensagemEnviada(conversa, resumoParaHistorico, { mensagemIdMeta, status: "enviada" });

    return { success: true };

  } catch (error) {

    console.error(`[WhatsApp] Falha ao enviar modelo "${nomeModelo}" para ${inquilino?.nome}:`, error.message);

    // Antes, uma falha de verdade (não só "modelo indisponível, caiu
    // pro texto livre") simplesmente desaparecia -- não sobrava
    // registro nenhum na tela de WhatsApp nem aviso pra equipe, então
    // ninguém ficava sabendo que o inquilino NÃO recebeu a cobrança.
    // Agora: registra a falha na própria conversa (aparece no
    // histórico, com o motivo) e avisa a equipe pelo sino.
    try {

      const conversa = await obterOuCriarConversa(inquilino);

      if (conversa) {
        await registrarMensagemEnviada(conversa, `⚠️ Falha ao enviar: ${resumoParaHistorico}`, {
          status: "falhou",
          erroDetalhe: error.message,
        });
      }

      const notificacaoService = require("./notificacaoService");

      // Motivo já no título (não só no corpo) -- dá pra saber o que
      // corrigir (token vencido, modelo, número...) sem abrir a
      // notificação. Corta se vier muito longo, a frase completa
      // continua na mensagem.
      const motivoResumido =
        error.message && error.message.length > 60 ? `${error.message.slice(0, 57)}...` : error.message;

      await notificacaoService.criar({
        origem: "WHATSAPP",
        titulo: `Falha ao enviar WhatsApp (${motivoResumido}): ${inquilino?.nome || "inquilino"}`,
        mensagem: `${resumoParaHistorico}\n\nMotivo: ${error.message}`,
        // Cai direto na conversa do inquilino, não só na tela de
        // WhatsApp genérica (ver whatsapp/page.jsx, que lê ?conversaId).
        link: conversa ? `/whatsapp?conversaId=${conversa.id}` : "/whatsapp",
        locadorId: inquilino?.id ? await locadorDoInquilino(inquilino.id) : null,
      });

    } catch (erroAoRegistrarFalha) {

      console.error("[WhatsApp] Falha ao registrar/avisar sobre falha de envio:", erroAoRegistrarFalha.message);

    }

    return { success: false, mensagem: error.message };

  }

}

/* ==========================================
   OS 4 EVENTOS
========================================== */

async function notificarNovaCobranca(receita, inquilino) {

  const link = receita.linkBoleto || "";

  // EFI e Asaas já devolvem um PDF de verdade em linkBoleto (dá pra
  // mandar direto como anexo). O BB não -- o link dele é uma página
  // interativa pra abrir no navegador, não um arquivo (a Meta recusa
  // mandar como "documento" algo que não é realmente um PDF). Nesse
  // caso, usa o PDF que o próprio sistema gera a partir dos dados que
  // o BB já registrou (ver boletoPdfService.js).
  const documentoUrl =
    receita.gatewayProvider === "BB"
      ? `${(process.env.BACKEND_PUBLIC_URL || "").replace(/\/$/, "")}/boletos/${receita.id}.pdf`
      : link || null;

  // Só o BB devolve linha digitável (Asaas não) -- quando tem, entra
  // na mensagem livre pra quem prefere copiar e colar no app do banco
  // em vez de abrir o link. Não dá pra acrescentar como parâmetro novo
  // no modelo aprovado da Meta (nomeModelo abaixo) sem reaprovar o
  // modelo lá, então só vai no texto alternativo mesmo.
  const linhaDigitavel = receita.linhaDigitavel || "";

  return enviarTemplateParaInquilino({
    inquilino,
    nomeModelo: "nova_cobranca_boleto",
    parametros: [inquilino.nome, formatarMoeda(receita.valor), formatarData(receita.vencimento), link],
    documentoUrl,
    resumoParaHistorico: `📄 Nova cobrança: R$ ${formatarMoeda(receita.valor)}, vencimento ${formatarData(receita.vencimento)}.`,
    textoFallback: `Olá ${inquilino.nome}, tudo bem?\n\nUma nova cobrança foi gerada para você:\n\n💰 Valor: R$ ${formatarMoeda(receita.valor)}\n📅 Vencimento: ${formatarData(receita.vencimento)}\n\n🔗 Link para pagamento (boleto/Pix): ${link}${linhaDigitavel ? `\n\n🔢 Linha digitável (copie e cole no app do seu banco):\n${linhaDigitavel}` : ""}\n\nQualquer dúvida, é só responder aqui.`,
  });

}

async function notificarLembreteVencimento(receita, inquilino) {

  // Mesmo link/linha digitável que "nova cobrança" já manda -- sem
  // isso, quem recebe só o lembrete precisa procurar a mensagem antiga
  // pra conseguir pagar. Só entra no texto alternativo (o modelo
  // aprovado da Meta tem as variáveis fixas, não dá pra acrescentar
  // sem reaprovar lá) -- pedido do usuário em 14/12/2026.
  const link = receita.linkBoleto || "";
  const linhaDigitavel = receita.linhaDigitavel || "";

  return enviarTemplateParaInquilino({
    inquilino,
    nomeModelo: "lembrete_vencimento",
    parametros: [inquilino.nome, formatarMoeda(receita.valor), formatarData(receita.vencimento)],
    documentoUrl: null,
    resumoParaHistorico: `⏰ Lembrete de vencimento: R$ ${formatarMoeda(receita.valor)}, vence ${formatarData(receita.vencimento)}.`,
    textoFallback: `Olá ${inquilino.nome}, tudo bem?\n\nPassando pra lembrar que sua cobrança vence em breve:\n\n💰 Valor: R$ ${formatarMoeda(receita.valor)}\n📅 Vencimento: ${formatarData(receita.vencimento)}${link ? `\n\n🔗 Link para pagamento (boleto/Pix): ${link}` : ""}${linhaDigitavel ? `\n\n🔢 Linha digitável (copie e cole no app do seu banco):\n${linhaDigitavel}` : ""}\n\nEvite atrasos garantindo o pagamento até a data. Qualquer dúvida, é só responder aqui.`,
  });

}

async function notificarCobrancaVencida(receita, inquilino) {

  // Mesma ideia do lembrete acima -- ver comentário lá.
  const link = receita.linkBoleto || "";
  const linhaDigitavel = receita.linhaDigitavel || "";

  return enviarTemplateParaInquilino({
    inquilino,
    nomeModelo: "cobranca_vencida",
    parametros: [inquilino.nome, formatarMoeda(receita.valor), formatarData(receita.vencimento)],
    documentoUrl: null,
    resumoParaHistorico: `⚠️ Cobrança vencida: R$ ${formatarMoeda(receita.valor)}, venceu ${formatarData(receita.vencimento)}.`,
    textoFallback: `Olá ${inquilino.nome}, tudo bem?\n\nNotamos que sua cobrança venceu e ainda não identificamos o pagamento:\n\n💰 Valor: R$ ${formatarMoeda(receita.valor)}\n📅 Vencimento: ${formatarData(receita.vencimento)}${link ? `\n\n🔗 Link para pagamento (boleto/Pix): ${link}` : ""}${linhaDigitavel ? `\n\n🔢 Linha digitável (copie e cole no app do seu banco):\n${linhaDigitavel}` : ""}\n\nSe já pagou, desconsidere esta mensagem. Caso contrário, regularize o quanto antes para evitar juros e multa. Qualquer dúvida, é só responder aqui.`,
  });

}

async function notificarPagamentoConfirmado(receita, inquilino) {

  return enviarTemplateParaInquilino({
    inquilino,
    nomeModelo: "pagamento_confirmado",
    parametros: [inquilino.nome, formatarMoeda(receita.valor), formatarData(receita.dataPagamento || new Date())],
    documentoUrl: null,
    resumoParaHistorico: `✅ Pagamento confirmado: R$ ${formatarMoeda(receita.valor)}.`,
    textoFallback: `Olá ${inquilino.nome}, tudo bem?\n\nRecebemos seu pagamento com sucesso! ✅\n\n💰 Valor: R$ ${formatarMoeda(receita.valor)}\n📅 Pago em: ${formatarData(receita.dataPagamento || new Date())}\n\nObrigado pela pontualidade! Qualquer dúvida, é só responder aqui.`,
  });

}

async function notificarNotaFiscalEmitida(receita, inquilino) {

  return enviarTemplateParaInquilino({
    inquilino,
    nomeModelo: "nota_fiscal_emitida",
    parametros: [inquilino.nome, receita.notaFiscalNumero || ""],
    documentoUrl: receita.notaFiscalPdfUrl,
    resumoParaHistorico: `🧾 Nota fiscal emitida: nº ${receita.notaFiscalNumero || "-"}.`,
    textoFallback: `Olá ${inquilino.nome}, tudo bem?\n\nSegue a nota fiscal referente ao seu pagamento. 🧾\n\nQualquer dúvida, é só responder aqui.`,
  });

}

function formatarKwh(valor) {
  return Number(valor || 0).toFixed(1).replace(".", ",");
}

// Aviso de consumo de energia (Rede de Energia) -- pedido do usuário
// em 30/12/2026. Mesmo esquema dos outros 4 avisos de cobrança (modelo
// aprovado na Meta, com fallback em texto livre), mas o "nomeModelo"
// aqui ainda não existe no Gerenciador do WhatsApp -- precisa ser
// criado e aprovado lá antes de funcionar fora da janela de 24h (ver
// enviarTemplateParaInquilino: sem modelo aprovado, só funciona se o
// inquilino tiver escrito recentemente).
async function notificarAlertaEnergiaAmarelo(kitnet, inquilino, percentual) {

  const percentualTexto = Math.round(percentual * 100);

  return enviarTemplateParaInquilino({
    inquilino,
    nomeModelo: "alerta_energia_amarelo",
    parametros: [inquilino.nome, String(percentualTexto)],
    documentoUrl: null,
    resumoParaHistorico: `🟡 Alerta de energia: ${percentualTexto}% do limite mensal já consumido.`,
    textoFallback: `Olá ${inquilino.nome}, tudo bem?\n\n🟡 Seu consumo de energia já está em ${percentualTexto}% do limite mensal combinado.\n\nFique de olho -- se passar do limite, o excedente será cobrado na próxima fatura. Qualquer dúvida, é só responder aqui.`,
  });

}

async function notificarAlertaEnergiaLimite(kitnet, inquilino, excedenteKwh, valorExcedenteCalculado) {

  return enviarTemplateParaInquilino({
    inquilino,
    nomeModelo: "alerta_energia_limite",
    parametros: [inquilino.nome, formatarKwh(excedenteKwh)],
    documentoUrl: null,
    resumoParaHistorico: `🔴 Limite de energia atingido -- ${formatarKwh(excedenteKwh)} kWh de excedente até agora.`,
    textoFallback: `Olá ${inquilino.nome}, tudo bem?\n\n🔴 Você atingiu o limite de energia combinado para este mês.\n\nO que passar do limite vira cobrança de excedente na próxima fatura (hoje já são ${formatarKwh(excedenteKwh)} kWh acima${valorExcedenteCalculado ? `, cerca de R$ ${formatarMoeda(valorExcedenteCalculado)}` : ""}). Economize energia pra reduzir esse valor até o fim do ciclo. Qualquer dúvida, é só responder aqui.`,
  });

}

/* ==========================================
   AVISO DE SISTEMA POR WHATSAPP (equipe, não inquilino)
   Usado por notificacaoService.criar() pra quem ligou "Receber avisos
   no WhatsApp" no perfil -- mesma notificação do sino, também lá.
========================================== */

// Sem Contato/Conversa (isso aqui é a equipe, não um inquilino) -- só
// tenta mandar e nunca deixa a notificação em si falhar por causa disso.
async function notificarSistemaWhatsapp(usuario, titulo, mensagem) {

  if (!usuario?.telefone) {
    return { success: false, mensagem: "Usuário sem telefone cadastrado." };
  }

  const texto = `🔔 *VIME* — ${titulo}\n\n${mensagem}`;

  // Parâmetro de template da Meta não aceita quebra de linha (erro
  // 132018, "Param text cannot have new-line/tab characters") --
  // mensagens com várias linhas (ex.: aprovação de Solicitação, com
  // Numero/Título/Valor cada um na sua linha) sempre falhavam aqui e
  // caíam no fallback de mensagem livre (só funciona dentro da janela
  // de 24h). Vira um separador " — " só pra esse envio -- o `texto`
  // livre acima continua com as quebras de linha normais.
  const mensagemTemplate = mensagem.replace(/[\t\n]+/g, ' — ').replace(/ {5,}/g, '    ');

  try {

    try {

      // Modelo "aviso_sistema" (2 parâmetros: título e mensagem) --
      // CONFIRMADO aprovado no WhatsApp Manager da Meta em 17/12/2026
      // (testado direto contra a API: aceito, status "accepted"). Antes
      // disso tinha sido removido daqui (ver commit "para de tentar
      // modelo aviso_sistema inexistente") por causa do erro 132001 --
      // mas isso foi ENQUANTO o modelo ainda não tinha sido aprovado,
      // não porque o modelo não existia pra sempre. Com modelo
      // aprovado, funciona pra QUALQUER número, mesmo sem o usuário ter
      // escrito pra gente nas últimas 24h -- é o jeito de resolver a
      // trava da janela de 24h (pedido do usuário em 17/12/2026).
      await metaWhatsappService.enviarTemplate(usuario.telefone, "aviso_sistema", [titulo, mensagemTemplate]);

    } catch (erroTemplate) {

      if (!erroEhDeModelo(erroTemplate.message)) throw erroTemplate;

      // Modelo rejeitado/desaprovado de novo por algum motivo -- cai na
      // mensagem livre (só funciona dentro da janela de 24h).
      await metaWhatsappService.enviarMensagem(usuario.telefone, texto);

    }

    return { success: true };

  } catch (error) {

    console.error(`[WhatsApp] Falha ao notificar ${usuario.nome} por WhatsApp:`, error.message);

    return { success: false, mensagem: error.message };

  }

}

module.exports = {
  notificarNovaCobranca,
  notificarLembreteVencimento,
  notificarCobrancaVencida,
  notificarPagamentoConfirmado,
  notificarNotaFiscalEmitida,
  notificarAlertaEnergiaAmarelo,
  notificarAlertaEnergiaLimite,
  notificarSistemaWhatsapp,
  obterOuCriarConversa,
};
