const { TuyaContext } = require("@tuya/tuya-connector-nodejs");

/*
  Integração com disjuntor(es)/tomada(s) WiFi controlados via Tuya Cloud
  -- mesmo jeito que o app Smart Life/Tuya Smart controla: a gente não
  fala direto com o aparelho, fala com a nuvem da Tuya, que repassa pro
  dispositivo (e também é de lá que vêm as leituras de corrente/tensão/
  potência, não direto do aparelho).

  Precisa de 3 variáveis no .env:
    TUYA_BASE_URL      -- endpoint do datacenter onde o Cloud Project
                          foi criado (Tuya IoT Platform > Cloud >
                          Project > Visão geral, campo "Data Center").
                          Ex.: https://openapi.tuyaus.com (Américas).
    TUYA_ACCESS_ID     -- "Access ID/Client ID" do projeto.
    TUYA_ACCESS_SECRET -- "Access Secret/Client Secret" do projeto.

  Além disso, cada disjuntor físico só aparece pra essa API DEPOIS de
  ser "linkado" ao projeto (Tuya IoT Platform > Cloud > Devices > Link
  Tuya App Account, usando a mesma conta do app Smart Life/Tuya Smart
  que já controla o aparelho) -- sem isso a API devolve dispositivo não
  encontrado mesmo com as credenciais certas.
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
// uma resposta de axios com isso dentro de `.data`, mas na prática (
// testado contra a API de verdade em 01/12/2026) não é assim; esse
// helper já trata "success: false" (a Tuya devolve HTTP 200 mesmo
// quando o comando falhou, ex.: dispositivo offline -- só o campo
// "success" avisa).
async function chamar(opcoes) {

  const tuya = obterContexto();

  const data = await tuya.request(opcoes);

  if (!data.success) {
    throw new Error(data.msg || `A Tuya recusou a chamada (código ${data.code}).`);
  }

  return data.result;

}

// DPs (data points) do disjuntor cadastrado (categoria "dlq" -- modelo
// zz-reclosingV1.1 "Breaker"), conferidos em 01/12/2026 direto contra a
// especificação real do aparelho (Tuya > Cloud > API Explorer > Query
// Properties -- endpoint /v1.0/iot-03/devices/{id}/specification) e
// contra uma leitura ao vivo, não por suposição:
//   switch           -- Boolean, liga/desliga (esse aparelho NÃO tem
//                        "switch_1", comum em tomada; mantido como
//                        fallback só por garantia com outro modelo).
//   phase_a          -- Raw (base64), sem campo "scale" documentado na
//                        especificação -- decodificado manualmente
//                        abaixo, 8 bytes: [tensão 2 bytes /10 em V]
//                        [corrente 3 bytes, já em mA] [potência 3
//                        bytes /10 em W]. Conferido contra o aparelho
//                        desligado (corrente/potência = 0, tensão ~204V
//                        de rede, bate com o esperado).
//   forward_energy_total -- Integer, scale 2 -- kWh acumulado.
//   leakage_current  -- Integer, scale 0 -- corrente de fuga em mA.
//   temp_value       -- Integer, scale 1 -- temperatura em °C.
//   fault            -- Bitmap de alarmes (curto, sobrecarga, fuga...).
function decodificarFaseA(base64) {

  if (!base64) return null;

  try {

    const bytes = Buffer.from(base64, "base64");

    if (bytes.length < 8) return null;

    const tensao = bytes.readUInt16BE(0) / 10;
    const corrente = ((bytes[2] << 16) | (bytes[3] << 8) | bytes[4]) / 1000;
    const potencia = ((bytes[5] << 16) | (bytes[6] << 8) | bytes[7]) / 10;

    return { tensao, corrente, potencia };

  } catch {
    return null;
  }

}

function mapearStatus(dps) {

  const porCodigo = {};
  for (const dp of dps || []) porCodigo[dp.code] = dp.value;

  const pegar = (...codigos) => {
    for (const codigo of codigos) {
      if (porCodigo[codigo] !== undefined) return porCodigo[codigo];
    }
    return null;
  };

  const fase = decodificarFaseA(pegar("phase_a"));
  const energiaTotal = pegar("forward_energy_total");
  const temperatura = pegar("temp_value");
  const fugaCorrente = pegar("leakage_current");

  return {
    ligado: pegar("switch", "switch_1"),
    tensao: fase?.tensao ?? null, // V
    corrente: fase?.corrente ?? null, // A
    potencia: fase?.potencia ?? null, // W
    consumoAcumuladoKwh: energiaTotal != null ? energiaTotal / 100 : null,
    temperaturaC: temperatura != null ? temperatura / 10 : null,
    correnteFugaMA: fugaCorrente, // já vem em mA (scale 0)
    falhaBruta: pegar("fault"), // bitmap -- 0 = sem alarme nenhum
    bruto: dps || [], // sempre junto, pra conferir/ajustar sem precisar chamar de novo
  };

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

const obterStatus = async (deviceId) => {

  const result = await chamar({
    method: "GET",
    path: `/v1.0/iot-03/devices/${deviceId}/status`,
  });

  return mapearStatus(result);

};

const enviarComando = (deviceId, codigo, valor) =>
  chamar({
    method: "POST",
    path: `/v1.0/iot-03/devices/${deviceId}/commands`,
    body: { commands: [{ code: codigo, value: valor }] },
  });

const ligar = (deviceId) => enviarComando(deviceId, "switch", true);
const desligar = (deviceId) => enviarComando(deviceId, "switch", false);

module.exports = {
  obterInfo,
  obterStatus,
  ligar,
  desligar,
};
