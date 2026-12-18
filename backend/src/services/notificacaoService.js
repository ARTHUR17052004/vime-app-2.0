const prisma = require("../config/prisma");
const { getIO } = require("../socket");
const pushService = require("./pushService");
const notificacaoConfigService = require("./notificacaoConfigService");
const { tipoDe, TIPOS } = require("../utils/tiposNotificacao");
const { doLink } = require("../utils/locadorDeRegistro");
const { notificarSistemaWhatsapp } = require("./whatsappAutomacaoService");

// Quem enxerga o quê:
//  - usuário que vê o sistema inteiro (sem locador): tudo, como sempre;
//  - usuário restrito a um locador: só o que é pra ele (usuarioId dele) ou
//    aviso geral marcado com o locador dele -- nunca aviso de outro
//    locador nem aviso sem locador conhecido;
//  - perfisAlvo (ver Administração > Notificações): se não for vazio,
//    só quem tem um desses perfis enxerga -- "fotografado" na hora de
//    criar, não muda se a regra for alterada depois.
const filtroVisivel = (usuarioId, locadorId, perfil) => ({
  AND: [
    locadorId
      ? { OR: [{ usuarioId }, { usuarioId: null, locadorId }] }
      : { OR: [{ usuarioId }, { usuarioId: null }] },
    { OR: [{ perfisAlvo: { isEmpty: true } }, { perfisAlvo: { has: perfil || "" } }] },
  ],
});

// Troca {{variavel}} pelo valor de verdade -- variavel ausente/null vira
// string vazia (melhor um buraco discreto do que "undefined" na tela).
const interpolar = (template, variaveis = {}) =>
  template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_match, chave) => {
    const valor = variaveis[chave];
    return valor === undefined || valor === null ? "" : String(valor);
  });

// Cada ponto que cria uma notificação já tem seu próprio texto padrão
// (sempre existiu) -- isso só troca pelo texto customizado quando o
// admin configurou um em Administração > Notificações. Sem
// customização, nada muda: mesmo texto de sempre.
const renderizarMensagem = async (tipoChave, variaveis, textoPadrao) => {

  const config = await notificacaoConfigService.obter(tipoChave);

  if (config.mensagemTemplate) {
    return interpolar(config.mensagemTemplate, variaveis);
  }

  return textoPadrao;

};

/* ==========================================
   CRIAR (usado pelos outros serviços:
   whatsapp, asaas, clicksign, sistema)
========================================== */

// `locadorId`: de qual locador é o assunto. Se quem chama não informar,
// descobre pelo link ("/kitnets/<id>", "/contratos/<id>"...). undefined =
// descobrir; null = sem locador (só quem vê tudo recebe).
const criar = async ({ usuarioId, origem, titulo, mensagem, link, locadorId }) => {

  const tipoChave = tipoDe({ origem, titulo });

  // O admin escolhe o que notificar (Administração > Notificações).
  // Desligado = nem cria. Tipo sem configuração continua ligado.
  const config = await notificacaoConfigService.obter(tipoChave);

  if (!config.ativo) return null;

  if (locadorId === undefined) locadorId = await doLink(link);

  // Restrição de perfil só vale pra aviso geral (sem usuarioId) -- um
  // aviso endereçado a uma pessoa específica já é por definição só
  // pra ela, independente do perfil dela.
  let perfisAlvo = !usuarioId ? config.perfis : [];

  // Alguns tipos exigem também a permissão "dona" do módulo (ver
  // tiposNotificacao.js, campo permissaoNecessaria) -- sem isso, um
  // perfil sem "whatsapp.visualizar" continuava recebendo aviso de
  // mensagem nova do WhatsApp mesmo sem poder abrir a conversa. Quando
  // existe, combina de verdade com "quem recebe" (em branco = todos os
  // perfis COM a permissão; perfis escolhidos = só quem estiver nos
  // dois ao mesmo tempo).
  const tipoInfo = TIPOS.find((t) => t.chave === tipoChave);

  if (!usuarioId && tipoInfo?.permissaoNecessaria) {

    const todosPerfis = await prisma.perfil.findMany({
      select: { nome: true, permissoes: true },
    });

    const perfisComPermissao = todosPerfis
      .filter(
        (p) =>
          p.nome === "ADMINISTRADOR" ||
          (p.permissoes || []).includes(tipoInfo.permissaoNecessaria)
      )
      .map((p) => p.nome);

    perfisAlvo =
      perfisAlvo.length > 0
        ? perfisAlvo.filter((p) => perfisComPermissao.includes(p))
        : perfisComPermissao;

  }

  // Título sempre em caixa alta -- pedido explícito, pra dar pra bater
  // o olho na lista de notificações e decidir na hora se vale abrir
  // (tipoDe/POR_TITULO acima já compara em maiúsculas, então isso não
  // quebra o catálogo nem o toggle de Administração > Notificações).
  const tituloExibido = (titulo || "").toUpperCase();

  // Trava GERAL contra duplicata -- antes cada chamador tinha que
  // lembrar da própria trava (ex.: Receita.avisoVencidoEnviadoEm), e um
  // deles esqueceu: o webhook PAYMENT_OVERDUE da Asaas não tinha
  // nenhuma, e como a Asaas reenvia esse evento pra mesma cobrança
  // (webhook retry/aviso periódico deles), virou 390+ notificações
  // idênticas pra mesma cobrança em 9 dias (bug relatado em
  // 19/11/2026). Essa trava mora aqui, central, pra proteger QUALQUER
  // chamador (Asaas, BB, Efí, WhatsApp, jobs...) -- inclusive os
  // futuros que esquecerem da própria. Mesmo título (já em caixa alta)
  // + mensagem + link + destinatário de novo dentro de 24h = ignora
  // (nunca trava quem chamou -- só não duplica o aviso).
  const JANELA_DEDUPE_MS = 24 * 60 * 60 * 1000;

  // A checagem acima (achar duplicata) e o create logo abaixo não eram
  // atômicos -- duas chamadas de criar() pra exatamente o mesmo aviso
  // quase ao mesmo tempo (ex.: o job de 15 em 15 min conferindo a Asaas
  // E um webhook real chegando quase junto pro mesmo PAYMENT_OVERDUE)
  // passavam as duas pelo "ainda não existe" antes de qualquer uma
  // inserir, e furavam a trava -- foi isso que manteve a "Cobrança
  // atrasada" do YAMIR duplicando de 15 em 15 min mesmo DEPOIS da trava
  // de dedupe já estar no ar (confirmado em produção em 23/11/2026).
  // pg_advisory_xact_lock serializa quem tenta criar o MESMO aviso ao
  // mesmo tempo (a segunda chamada espera a primeira commitar antes de
  // fazer a própria checagem) e solta sozinho no fim da transação --
  // seguro com conexão via PgBouncer (diferente da versão "session"
  // desse lock, que vazaria entre conexões do pool).
  const chaveDedupe = `${tituloExibido}|${mensagem}|${link || ""}|${locadorId || ""}|${usuarioId || ""}`;

  const notificacao = await prisma.$transaction(async (tx) => {

    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${chaveDedupe})::bigint)`;

    const duplicata = await tx.notificacao.findFirst({
      where: {
        titulo: tituloExibido,
        mensagem,
        link: link || null,
        locadorId: locadorId || null,
        usuarioId: usuarioId || null,
        createdAt: { gte: new Date(Date.now() - JANELA_DEDUPE_MS) },
      },
      select: { id: true },
    });

    if (duplicata) return null;

    return tx.notificacao.create({
      data: {
        usuarioId: usuarioId || null,
        origem,
        titulo: tituloExibido,
        mensagem,
        link: link || null,
        locadorId: locadorId || null,
        perfisAlvo,
      },
    });

  });

  if (!notificacao) return null;

  const io = getIO();

  // Alvo específico (usuarioId): só agora dá pra saber se ESSA pessoa
  // está com `notificacoesAtivas = false` (pausa geral, ver
  // Usuario.notificacoesAtivas) -- se sim, nem tempo real nem push vão
  // pra ela. Aviso de perfil/geral não precisa disso: o cliente sempre
  // confirma de novo via listarNaoLidas, que já respeita a pausa.
  const destinatarioPausado = usuarioId
    ? Boolean((await prisma.usuario.findUnique({ where: { id: usuarioId }, select: { notificacoesAtivas: true } }))?.notificacoesAtivas === false)
    : false;

  if (io) {

    if (usuarioId) {

      // Em tempo real só pro usuário dono, se especificado -- e só se
      // ele não estiver com as notificações pausadas.
      if (!destinatarioPausado) io.to(`usuario:${usuarioId}`).emit("notificacao:nova", notificacao);

    } else if (perfisAlvo.length > 0) {

      // Restrito a perfil: não dá pra confiar só em rooms de
      // locador/irrestritos pra não vazar pra quem não devia (ver
      // tiposNotificacao.js) -- manda só um sinal de "tem coisa nova"
      // pros perfis certos, sem o conteúdo. O cliente confirma visibilidade
      // de verdade buscando de novo pela API (já filtrada por
      // perfisAlvo) antes de mostrar som/popup.
      perfisAlvo.forEach((perfilAlvo) => {
        io.to(`perfil:${perfilAlvo}`).emit("notificacao:verificar");
      });

    } else {

      // Aviso geral: só quem vê tudo + os usuários daquele locador (nunca
      // socket sem login nem usuário de outro locador).
      let destino = io.to("irrestritos");
      if (locadorId) destino = destino.to(`locador:${locadorId}`);
      destino.emit("notificacao:nova", notificacao);

    }

  }

  // Notificação de verdade no celular (funciona até com o app
  // fechado) -- só pra quem já ativou isso no aparelho dele (ver
  // pushService.js). Nunca deve derrubar a criação da notificação em
  // si, então qualquer falha aqui só fica no log.
  const payloadPush = {
    id: notificacao.id,
    title: titulo,
    body: mensagem,
    url: link || "/",
  };

  if (config.push && !destinatarioPausado) Promise.resolve(
    usuarioId
      ? pushService.enviarPara(usuarioId, payloadPush)
      : pushService.enviarParaTodos(payloadPush, locadorId || null, perfisAlvo)
  ).catch((erro) => console.error("[push] Falha ao notificar:", erro.message));

  // WhatsApp: mesmo aviso, pra quem ligou "Receber avisos no WhatsApp" no
  // perfil dele. Best-effort (ver notificarSistemaWhatsapp) -- nunca deve
  // travar nem derrubar a criação da notificação em si. `notificacoesAtivas:
  // true` respeita a pausa geral (ver Usuario.notificacoesAtivas) -- não
  // confunde com o aprovador fixo de Solicitações por WhatsApp, que é um
  // fluxo à parte e continua ligado mesmo pausado (ver solicitacaoService.js).
  (async () => {

    const destinatarios = await prisma.usuario.findMany({
      where: {
        notificarWhatsapp: true,
        notificacoesAtivas: true,
        telefone: { not: null },
        ...(usuarioId
          ? { id: usuarioId }
          : locadorId
            ? { OR: [{ locadorId: null }, { locadorId }] }
            : { locadorId: null }),
        ...(perfisAlvo.length > 0
          ? { perfil: { nome: { in: perfisAlvo } } }
          : {}),
      },
    });

    for (const destinatario of destinatarios) {
      await notificarSistemaWhatsapp(destinatario, titulo, mensagem);
    }

  })().catch((erro) => console.error("[whatsapp] Falha ao notificar:", erro.message));

  return notificacao;
};

/* ==========================================
   LISTAR NÃO LIDAS (pro sininho)
========================================== */

// De propósito COM limite (mesmo padrão de listarHistorico logo abaixo,
// que já tinha) -- sem isso, um backlog grande (ex.: bug de duplicata
// de 19/11/2026, que sozinho deixou 1735 não lidas na hora) deixava
// essa consulta lenta/pesada o bastante pra falhar, e o hook do
// sininho (useNotificacoes.js) só loga o erro e silenciosamente mostra
// "0 notificações" -- mais enganoso que mostrar as mais recentes e
// pronto (não lida muito tempo? tem o alerta diário repetindo pra não
// deixar esquecer, ver atualizarStatusVistoriasJob/lembrarVistoriasPendentesJob).
// `notificacoesAtivas === false` (ver Usuario.notificacoesAtivas): nem
// consulta -- pausa geral, pedido do usuário em 18/12/2026. Continua
// marcando normal quando ele abre/lê alguma (marcarComoLida), só não
// aparece nada de NOVO enquanto estiver pausado.
const listarNaoLidas = async (usuarioId, locadorId, perfil, notificacoesAtivas = true) => {

  if (notificacoesAtivas === false) return [];

  return prisma.notificacao.findMany({
    where: {
      lida: false,
      ...filtroVisivel(usuarioId, locadorId, perfil),
    },
    orderBy: {
      createdAt: "desc",
    },
    take: 200,
  });

};

/* ==========================================
   LISTAR HISTÓRICO (já lidas)
========================================== */

const listarHistorico = async (usuarioId, locadorId, perfil) => {

  return prisma.notificacao.findMany({
    where: {
      lida: true,
      ...filtroVisivel(usuarioId, locadorId, perfil),
    },
    orderBy: {
      createdAt: "desc",
    },
    take: 50,
  });

};

/* ==========================================
   MARCAR COMO LIDA
========================================== */

const marcarComoLida = async (id) => {

  return prisma.notificacao.update({
    where: { id },
    data: {
      lida: true,
      lidaEm: new Date(),
    },
  });

};

/* ==========================================
   MARCAR TODAS COMO LIDAS
========================================== */

const marcarTodasComoLidas = async (usuarioId, locadorId, perfil) => {

  return prisma.notificacao.updateMany({
    where: {
      lida: false,
      ...filtroVisivel(usuarioId, locadorId, perfil),
    },
    data: {
      lida: true,
      lidaEm: new Date(),
    },
  });

};

/* ==========================================
   REMOVER PELO LINK (registro apagado -- ex.:
   vistoriaService.remover -- não deixa notificação
   velha abrindo em "não encontrada")
========================================== */

const removerPorLink = async (link) => {

  return prisma.notificacao.deleteMany({
    where: { link },
  });

};

module.exports = {
  criar,
  renderizarMensagem,
  listarNaoLidas,
  listarHistorico,
  marcarComoLida,
  marcarTodasComoLidas,
  removerPorLink,
};
