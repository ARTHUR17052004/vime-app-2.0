const crypto = require("crypto");
const axios = require("axios");

/*
  Cliente TTLock Cloud -- plataforma DIFERENTE da Tuya (tuyaClient.js),
  escolhida em 15/12/2026 depois de confirmar que a fechadura Tuya que
  já temos (categoria "jtmspro") não consegue bloquear/excluir uma
  senha remotamente nem criar senha temporária por API (ver comentários
  em tuyaFechaduraService.js) -- é limitação da categoria/firmware, não
  bug nosso. A TTLock tem endpoint oficial de excluir senha remotamente
  via gateway (sem precisar estar perto fisicamente), que é exatamente
  o que faltava.

  Precisa de 3 coisas no .env, NENHUMA ainda preenchida (aguardando
  aprovação da conta de desenvolvedor, pedida em 15/12/2026):
    TTLOCK_CLIENT_ID / TTLOCK_CLIENT_SECRET -- da aplicação criada em
      https://euopen.ttlock.com (painel de desenvolvedor).
    TTLOCK_USERNAME / TTLOCK_PASSWORD -- NÃO é o login do painel de
      desenvolvedor -- é uma conta "normal" do app TTLock (pode
      registrar uma nova via API, ver registrarUsuario abaixo), dona
      das fechaduras. A senha vai em texto puro no .env; esse módulo
      manda ela em MD5 (exigência da própria TTLock) só na hora de
      autenticar, nunca gravada/logada já hasheada em outro lugar.

  Host da API: api.sciener.com, confirmado direto na documentação
  oficial (euopen.ttlock.com/doc/api/...) em 15/12/2026 -- "euopen" é
  só o site de DOCUMENTAÇÃO, a API de verdade é sempre sciener.com.
*/

const API_BASE = "https://api.sciener.com";

const md5 = (texto) => crypto.createHash("md5").update(texto).digest("hex");

let tokenCache = null; // { accessToken, expiraEm (epoch ms) }

// POST form-urlencoded (padrão OAuth2 da TTLock, diferente do resto da
// API que usa querystring/JSON) -- confirmado na doc oficial de
// autenticação (euopen.ttlock.com/doc/oauth2).
const obterAccessToken = async () => {

  if (tokenCache && tokenCache.expiraEm > Date.now() + 60_000) {
    return tokenCache.accessToken;
  }

  const clientId = process.env.TTLOCK_CLIENT_ID;
  const clientSecret = process.env.TTLOCK_CLIENT_SECRET;
  const username = process.env.TTLOCK_USERNAME;
  const senha = process.env.TTLOCK_PASSWORD;

  if (!clientId || !clientSecret || !username || !senha) {
    throw new Error(
      "TTLock não configurado -- faltam TTLOCK_CLIENT_ID/TTLOCK_CLIENT_SECRET/TTLOCK_USERNAME/TTLOCK_PASSWORD no .env."
    );
  }

  const params = new URLSearchParams({
    clientId,
    clientSecret,
    username,
    password: md5(senha),
    grant_type: "password",
  });

  const { data } = await axios.post(`${API_BASE}/oauth2/token`, params.toString(), {
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
  });

  if (!data?.access_token) {
    throw new Error(data?.errmsg || "A TTLock não devolveu um access_token válido.");
  }

  tokenCache = {
    accessToken: data.access_token,
    expiraEm: Date.now() + (data.expires_in || 3600) * 1000,
  };

  return tokenCache.accessToken;

};

// Todo endpoint "de ação" da TTLock exige clientId + accessToken +
// date (epoch ms) junto dos parâmetros próprios -- centralizado aqui
// pra não repetir em cada função do ttlockService.
const chamar = async (path, parametrosExtras = {}) => {

  const accessToken = await obterAccessToken();

  const params = new URLSearchParams({
    clientId: process.env.TTLOCK_CLIENT_ID,
    accessToken,
    date: String(Date.now()),
    ...parametrosExtras,
  });

  const { data } = await axios.post(`${API_BASE}${path}`, params.toString(), {
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
  });

  // A TTLock devolve erro como {errcode, errmsg} com HTTP 200 (igual a
  // Tuya faz com success:false) -- errcode 0 é sucesso.
  if (data?.errcode) {
    throw new Error(`${data.errmsg || "Erro na TTLock"} (errcode ${data.errcode})`);
  }

  return data;

};

// Registra uma conta "dona das fechaduras" pela própria API, sem
// precisar abrir o app -- útil pra criar a conta de serviço da VIME
// sem depender de SMS/e-mail de verificação do app comum. Confirmado
// na doc oficial (POST /v3/user/register) em 15/12/2026, AINDA NÃO
// TESTADO ao vivo (aguardando aprovação da conta de desenvolvedor).
const registrarUsuario = async (username, senha) => {

  const clientId = process.env.TTLOCK_CLIENT_ID;
  const clientSecret = process.env.TTLOCK_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error("TTLock não configurado -- faltam TTLOCK_CLIENT_ID/TTLOCK_CLIENT_SECRET no .env.");
  }

  const params = new URLSearchParams({
    clientId,
    clientSecret,
    username,
    password: md5(senha),
    date: String(Date.now()),
  });

  const { data } = await axios.post(`${API_BASE}/v3/user/register`, params.toString(), {
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
  });

  if (data?.errcode) {
    throw new Error(`${data.errmsg || "Erro ao registrar usuário na TTLock"} (errcode ${data.errcode})`);
  }

  return data;

};

module.exports = { chamar, obterAccessToken, registrarUsuario };
