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

// `.request()` devolve a resposta inteira do axios -- o envelope de
// verdade da Tuya (success/result/msg/code) vem dentro de `.data`, não
// solto na raiz. Esse helper já tira isso e já trata "success: false"
// (a Tuya devolve HTTP 200 mesmo quando o comando falhou, ex.:
// dispositivo offline -- só o campo "success" avisa).
async function chamar(opcoes) {

  const tuya = obterContexto();

  const { data } = await tuya.request(opcoes);

  if (!data.success) {
    throw new Error(data.msg || `A Tuya recusou a chamada (código ${data.code}).`);
  }

  return data.result;

}

// DPs (data points) mais comuns em tomada/disjuntor Tuya com medição de
// energia -- nem todo aparelho expõe todos; o que não vier fica null.
// IMPORTANTE: os fatores de escala abaixo (cur_current em mA, cur_power
// em 0.1W, add_ele em 0.01kWh) são os mais comuns no catálogo Tuya, mas
// PRECISAM ser conferidos contra o aparelho de verdade -- Tuya IoT
// Platform > Cloud > API Explorer > Device Control > "Obter status do
// dispositivo", olhando o "scale" de cada código nessa tela. Um
// aparelho fora desse padrão dá número errado aqui sem dar erro nenhum
// (a chamada funciona normal, só o valor convertido fica errado).
function mapearStatus(dps) {

  const porCodigo = {};
  for (const dp of dps || []) porCodigo[dp.code] = dp.value;

  const pegar = (...codigos) => {
    for (const codigo of codigos) {
      if (porCodigo[codigo] !== undefined) return porCodigo[codigo];
    }
    return null;
  };

  const corrente = pegar("cur_current");
  const tensao = pegar("cur_voltage");
  const potencia = pegar("cur_power");
  const consumoAcumulado = pegar("add_ele");

  return {
    ligado: pegar("switch_1", "switch"),
    corrente: corrente != null ? corrente / 1000 : null, // mA -> A
    tensao: tensao != null ? tensao / 10 : null, // 0.1V -> V
    potencia: potencia != null ? potencia / 10 : null, // 0.1W -> W
    consumoAcumuladoKwh: consumoAcumulado != null ? consumoAcumulado / 100 : null, // 0.01kWh -> kWh
    bruto: dps || [], // sempre junto, pra conferir/ajustar a escala sem precisar chamar de novo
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

const ligar = (deviceId) => enviarComando(deviceId, "switch_1", true);
const desligar = (deviceId) => enviarComando(deviceId, "switch_1", false);

module.exports = {
  obterInfo,
  obterStatus,
  ligar,
  desligar,
};
