const { TuyaContext } = require("@tuya/tuya-connector-nodejs");

/*
  Cliente Tuya Cloud compartilhado -- mesmo projeto/credenciais usados
  pelo disjuntor (tuyaService.js) e agora também pela fechadura
  (tuyaFechaduraService.js). Extraído daqui em 08/12/2026 pra não
  duplicar a autenticação -- continua precisando dos mesmos 3 .env:
  TUYA_BASE_URL, TUYA_ACCESS_ID, TUYA_ACCESS_SECRET (ver comentário
  original em tuyaService.js).
*/

let contexto = null;

function obterContexto() {

  if (contexto) return contexto;

  const baseUrl = process.env.TUYA_BASE_URL;
  const accessKey = process.env.TUYA_ACCESS_ID;
  const secretKey = process.env.TUYA_ACCESS_SECRET;

  if (!baseUrl || !accessKey || !secretKey) {
    throw new Error(
      "Tuya não configurado -- faltam TUYA_BASE_URL/TUYA_ACCESS_ID/TUYA_ACCESS_SECRET no .env."
    );
  }

  contexto = new TuyaContext({ baseUrl, accessKey, secretKey });

  return contexto;

}

// `.request()` já devolve o envelope de verdade da Tuya (success/
// result/msg/code) direto na raiz -- os tipos (.d.ts) do pacote sugerem
// uma resposta de axios com isso dentro de `.data`, mas na prática não
// é assim; esse helper já trata "success: false" (a Tuya devolve HTTP
// 200 mesmo quando o comando falhou).
async function chamar(opcoes) {

  const tuya = obterContexto();

  const data = await tuya.request(opcoes);

  if (!data.success) {
    throw new Error(data.msg || `A Tuya recusou a chamada (código ${data.code}).`);
  }

  return data.result;

}

const obterInfo = async (deviceId) => {

  const result = await chamar({
    method: "GET",
    path: `/v1.0/iot-03/devices/${deviceId}`,
  });

  return {
    nome: result?.name || null,
    online: !!result?.online,
    categoria: result?.category || null,
  };

};

module.exports = { chamar, obterInfo };
