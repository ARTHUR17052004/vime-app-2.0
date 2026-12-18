// Força UTC pro processo inteiro, ANTES de qualquer outro require --
// sem isso, o Prisma escreve campos "timestamp without time zone"
// (todo DateTime do schema sem @db.Timestamptz, que é a maioria) usando
// o fuso do SISTEMA OPERACIONAL do servidor pra decidir a hora "de
// parede" a gravar, enquanto LÊ esses mesmos campos tratando os dígitos
// como se já fossem UTC -- essa assimetria desalinha valores que
// deveriam ser idênticos (ex.: Receita.vencimento copiado direto de
// Contrato.dataInicio saiu 3h na frente, virando o dia seguinte errado
// na tela pro fuso de Brasília). Bug relatado em 27/11/2026 (contrato
// da ERIKA LIMA DE ALENCAR, vencimento da 1ª cobrança saiu 26/11 em vez
// de 27/11, mesmo com Contrato.dataInicio = 27/11 certinho no banco).
process.env.TZ = "UTC";

require("dotenv").config();

const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const morgan = require("morgan");
const http = require("http");
const cookieParser = require("cookie-parser");
const jwt = require("jsonwebtoken");
const { Server } = require("socket.io");

const iniciarJobs = require("./src/jobs");
const { setIO, registrarConexao, removerConexao } = require("./src/socket");
const prisma = require("./src/config/prisma");

const authRoutes = require("./src/routes/authRoutes");
const auditoriaRoutes = require("./src/routes/auditoriaRoutes");
const usuarioRoutes = require("./src/routes/usuarioRoutes");
const perfilRoutes = require("./src/routes/perfilRoutes");
const locadorRoutes = require("./src/routes/locadorRoutes");
const unidadeRoutes = require("./src/routes/unidadeRoutes");
const kitnetRoutes = require("./src/routes/kitnetRoutes");
const inquilinoRoutes = require("./src/routes/inquilinoRoutes");
const contratoRoutes = require("./src/routes/contratoRoutes");
const receitaRoutes = require("./src/routes/receitaRoutes");
const despesaRoutes = require("./src/routes/despesaRoutes");
const financeiroRoutes = require("./src/routes/financeiroRoutes");
const dashboardRoutes = require("./src/routes/dashboardRoutes");
const asaasRoutes = require("./src/routes/asaasRoutes");
const bbRoutes = require("./src/routes/bbRoutes");
const contaPagamentoRoutes = require("./src/routes/contaPagamentoRoutes");
const clicksignRoutes = require("./src/routes/clicksignRoutes");
const solicitacaoRoutes = require("./src/routes/solicitacaoRoutes");
const chamadoRoutes = require("./src/routes/chamadoRoutes");
const vistoriaRoutes = require("./src/routes/vistoriaRoutes");
const logRoutes = require("./src/routes/logRoutes");
const sessaoRoutes = require("./src/routes/sessaoRoutes");
const whatsappRoutes = require("./src/routes/whatsappRoutes");
const notificacaoRoutes = require("./src/routes/notificacaoRoutes");
const buscaRoutes = require("./src/routes/buscaRoutes");
const configuracaoRoutes = require("./src/routes/configuracaoRoutes");
const modeloDocumentoRoutes = require("./src/routes/modeloDocumentoRoutes");
const campoObrigatorioRoutes = require("./src/routes/campoObrigatorioRoutes");
const feriadoRoutes = require("./src/routes/feriadoRoutes");
const centroCustoRoutes = require("./src/routes/centroCustoRoutes");
const signatarioFixoRoutes = require("./src/routes/signatarioFixoRoutes");
const pushRoutes = require("./src/routes/pushRoutes");
const relatorioRoutes = require("./src/routes/relatorioRoutes");
const insightsRoutes = require("./src/routes/insightsRoutes");
const sabadoRoutes = require("./src/routes/sabadoRoutes");
const assistenteRoutes = require("./src/routes/assistenteRoutes");
const tuyaRoutes = require("./src/routes/tuyaRoutes");
const energiaRoutes = require("./src/routes/energiaRoutes");
const fechaduraRoutes = require("./src/routes/fechaduraRoutes");
const serasaRoutes = require("./src/routes/serasaRoutes");
const agendaRoutes = require("./src/routes/agendaRoutes");
const kanbanRoutes = require("./src/routes/kanbanRoutes");
const feedbackRoutes = require("./src/routes/feedbackRoutes");
const feedbackPublicoRoutes = require("./src/routes/feedbackPublicoRoutes");
const boletoPublicoRoutes = require("./src/routes/boletoPublicoRoutes");

const errorMiddleware = require("./src/middlewares/errorMiddleware");

const app = express();
const PORT = process.env.PORT || 3001;

// Atrás de proxy reverso (HTTPS termina antes de chegar no Node): sem
// isso, req.protocol sempre volta "http", mesmo em requisições https reais.
// Isso já causou o webhook da Asaas ser registrado como http:// por engano.
app.set("trust proxy", 1);

/* ===========================
   CORS
=========================== */
const { origensPermitidas } = require("./src/utils/origensPermitidas");

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || origensPermitidas.includes(origin)) {
        return callback(null, true);
      }

      return callback(new Error("Origem não permitida pelo CORS."));
    },
    credentials: true,
  })
);

app.use(
  helmet({
    hsts: process.env.NODE_ENV === "production",
  })
);
app.use(morgan("dev"));
// Padrão do Express é 100kb — pequeno demais pra PDFs/DOCX em base64
// (upload de documentos pra Clicksign, geração de contrato, etc.)
// `verify` guarda os bytes originais em req.rawBody -- necessário pra
// conferir a assinatura HMAC do webhook da Clicksign, que precisa do
// corpo exato recebido, não de uma versão reserializada do JSON.
// 250mb: fotos/vídeos (base64, ~37% maior que o arquivo original) não
// têm mais um teto apertado -- ver utils/arquivoMidia.js no frontend
// (checa antes de enviar) e o client_max_body_size do Nginx na frente
// (sem isso aqui combinado lá, um upload grande nunca chega no Node).
app.use(
  express.json({
    limit: "250mb",
    verify: (req, res, buf) => {
      req.rawBody = buf;
    },
  })
);
app.use(cookieParser());

// Sem isso, pelo menos um navegador mobile chegou a reabrir uma página
// de detalhe (ex.: /vistorias/:id) com uma resposta 404 antiga guardada
// em cache -- o registro já existia de novo no banco, mas a tela ainda
// mostrava "não encontrada" até dar F5. A API nunca deveria ser cacheada
// pelo navegador; isso é regra pra toda rota, não só pra essa.
app.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

app.get("/health", (req, res) => {
  return res.status(200).json({
    success: true,
    data: {
      status: "ok",
      api: "VIME 2.0 Backend",
      version: "1.0.0",
    },
  });
});

app.use("/auth", authRoutes);
app.use("/usuarios", usuarioRoutes);
app.use("/perfis", perfilRoutes);
app.use("/locadores", locadorRoutes);
app.use("/unidades", unidadeRoutes);
app.use("/kitnets", kitnetRoutes);
app.use("/inquilinos", inquilinoRoutes);
app.use("/contratos", contratoRoutes);
app.use("/receitas", receitaRoutes);
app.use("/despesas", despesaRoutes);
app.use("/financeiro", financeiroRoutes);
app.use("/dashboard", dashboardRoutes);
app.use("/solicitacoes", solicitacaoRoutes);
app.use("/suporte", chamadoRoutes);
app.use("/vistorias", vistoriaRoutes);
app.use("/auditoria", auditoriaRoutes);
app.use("/asaas", asaasRoutes);
app.use("/bb", bbRoutes);
app.use("/contas-pagamento", contaPagamentoRoutes);
app.use("/clicksign", clicksignRoutes);
app.use("/logs", logRoutes);
app.use("/sessoes", sessaoRoutes);
app.use("/whatsapp", whatsappRoutes);
app.use("/notificacoes", notificacaoRoutes);
app.use("/push", pushRoutes);
app.use("/busca", buscaRoutes);
app.use("/configuracoes", configuracaoRoutes);
app.use("/feriados", feriadoRoutes);
app.use("/centros-custo", centroCustoRoutes);
app.use("/modelos-documento", modeloDocumentoRoutes);
app.use("/campos-obrigatorios", campoObrigatorioRoutes);
app.use("/signatarios-fixos", signatarioFixoRoutes);
app.use("/relatorios", relatorioRoutes);
app.use("/insights", insightsRoutes);
app.use("/sabado", sabadoRoutes);
app.use("/assistente", assistenteRoutes);
app.use("/disjuntores", tuyaRoutes);
app.use("/energia", energiaRoutes);
app.use("/fechaduras", fechaduraRoutes);
app.use("/serasa", serasaRoutes);
app.use("/agenda", agendaRoutes);
app.use("/kanban", kanbanRoutes);
app.use("/feedbacks", feedbackRoutes);
app.use("/feedback-publico", feedbackPublicoRoutes);
app.use("/boletos", boletoPublicoRoutes);

app.use((req, res) => {
  return res.status(404).json({
    success: false,
    message: "Rota não encontrada.",
  });
});

app.use(errorMiddleware);

/* ===========================
   SERVIDOR HTTP + SOCKET.IO
=========================== */
const httpServer = http.createServer(app);

const io = new Server(httpServer, {
  cors: {
    origin: origensPermitidas,
    credentials: true,
  },
});

/* ===========================
   AUTENTICAÇÃO DO SOCKET
   Lê o mesmo cookie "token" do login
   e coloca o usuário numa sala própria,
   pra notificações filtradas por usuário.
=========================== */

function parseCookies(cookieHeader = "") {
  return cookieHeader
    .split(";")
    .map((v) => v.trim())
    .filter(Boolean)
    .reduce((acc, item) => {
      const [key, ...rest] = item.split("=");
      acc[key] = decodeURIComponent(rest.join("="));
      return acc;
    }, {});
}

io.use(async (socket, next) => {
  try {
    const cookies = parseCookies(socket.handshake.headers.cookie);
    const token = socket.handshake.auth?.token || cookies.token;

    if (!token) {
      return next();
    }

    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET || "vime_secret_dev"
    );

    // Mesma correção de authMiddleware.js (commit 03a8a0c) -- aqui NUNCA
    // tinha sido aplicada: perfil/locadorId/ativo vinham direto do JWT
    // (até 30 dias velho no app instalado), então um usuário realocado
    // de locador (ex.: SH -> ARA) continuava entrando na sala
    // `locador:<antigo>` e recebendo notificação em tempo real de dados
    // da empresa errada, mesmo já sem acesso nenhum por HTTP -- bug
    // relatado de novo em 26/11/2026 (SH aparecendo pro usuário da ARA
    // no mobile). Sempre busca fresco do banco antes de entrar em
    // qualquer sala.
    const usuarioAtual = await prisma.usuario.findUnique({
      where: { id: decoded.id },
      include: { perfil: true },
    });

    if (!usuarioAtual || !usuarioAtual.ativo) {
      return next();
    }

    socket.usuario = {
      id: usuarioAtual.id,
      nome: usuarioAtual.nome,
      email: usuarioAtual.email,
      perfil: (usuarioAtual.perfil?.nome || "").trim(),
      ativo: usuarioAtual.ativo,
      locadorId: usuarioAtual.locadorId || null,
    };

    next();
  } catch (error) {
    next();
  }
});

io.on("connection", (socket) => {
  if (socket.usuario?.id) {
    socket.join(`usuario:${socket.usuario.id}`);
    // Aviso geral só chega a quem vê tudo ou ao locador do usuário.
    socket.join(socket.usuario.locadorId ? `locador:${socket.usuario.locadorId}` : "irrestritos");
    // Aviso restrito a perfil (ver Administração > Notificações).
    if (socket.usuario.perfil) socket.join(`perfil:${socket.usuario.perfil}`);
    registrarConexao(socket);
  }

  socket.on("disconnect", () => {
    removerConexao(socket);
  });
});

setIO(io);

httpServer.listen(PORT, () => {
  console.log(
    `[VIME 2.0] Servidor iniciado com sucesso na porta ${PORT}`
  );
  iniciarJobs();
});