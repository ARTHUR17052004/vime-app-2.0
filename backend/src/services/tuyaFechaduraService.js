const { chamar, obterInfo } = require("./tuyaClient");

/*
  Integração com fechadura digital Tuya (categoria "ms" -- Smart Lock),
  pedido do usuário em 08/12/2026: "a mesma gama de controle que
  fizemos para os disjuntores". MESMO projeto/credenciais Tuya do
  disjuntor (TUYA_BASE_URL/TUYA_ACCESS_ID/TUYA_ACCESS_SECRET), e a
  fechadura física também precisa ser "linkada" ao projeto do mesmo
  jeito (Tuya IoT Platform > Cloud > Devices > Link Tuya App Account) --
  ver tuyaService.js pro passo a passo completo.

  Diferente do disjuntor (um "switch" DP simples), destrancar/trancar
  remotamente passa por um fluxo de "ticket" exigido pela própria Tuya
  por segurança (confirmado contra a documentação oficial --
  developer.tuya.com/en/docs/cloud/doorlock-api-remoteopen):
    1) POST /v1.0/smart-lock/devices/{id}/password-ticket
       -> devolve { ticket_id, ticket_key, expire_time }, válido por
          poucos minutos.
    2) POST /v1.0/devices/{id}/door-lock/password-free/open-door
       com { ticket_id } -- de fato destranca.
  Trancar remotamente usa esse MESMO ticket, só muda o endpoint:
    POST /v1.0/smart-lock/devices/{id}/password-free/door-operate
    com { ticket_id, open: false }.
  Nem toda fechadura suporta trancar remotamente (só "all-in-one WiFi",
  segundo a documentação) -- se a Tuya recusar, o erro já vem com a
  mensagem dela explicando (chamar() já trata "success: false").

  Os nomes de DP de status (bateria, se tá aberta/fechada etc.) variam
  de fechadura pra fechadura dentro da categoria "ms" -- mapearStatus
  tenta várias variações conhecidas (mesmo padrão defensivo que
  tuyaService.mapearStatus já usa pro disjuntor) e sempre devolve
  `bruto` com os DPs originais, pra conferir/ajustar sem precisar
  chamar de novo.
*/

function mapearStatus(dps) {

  const porCodigo = {};
  for (const dp of dps || []) porCodigo[dp.code] = dp.value;

  const pegar = (...codigos) => {
    for (const codigo of codigos) {
      if (porCodigo[codigo] !== undefined) return porCodigo[codigo];
    }
    return null;
  };

  const bateriaPercentual = pegar("residual_electricity");
  const bateriaNivel = pegar("battery_state");
  const trancada = pegar("lock_motor_state", "closed_opened", "open_close");
  const portaAberta = pegar("door_opened");
  const alerta = pegar("alarm_lock");
  const sequestro = pegar("hijack");

  return {
    trancada,
    bateriaPercentual,
    bateriaNivel,
    portaAberta,
    alerta,
    sequestro: sequestro === true,
    bruto: dps || [],
  };

}

const obterStatus = async (deviceId) => {

  const result = await chamar({
    method: "GET",
    path: `/v1.0/iot-03/devices/${deviceId}/status`,
  });

  return mapearStatus(result);

};

// Ticket de curta duração exigido pela Tuya antes de qualquer comando
// remoto na fechadura -- um por ação, nunca reaproveitado (expira
// rápido, ver expire_time devolvido).
const obterTicket = async (deviceId) => {

  const result = await chamar({
    method: "POST",
    path: `/v1.0/smart-lock/devices/${deviceId}/password-ticket`,
  });

  if (!result?.ticket_id) {
    throw new Error("A Tuya não devolveu um ticket válido pra essa fechadura.");
  }

  return result.ticket_id;

};

const destrancar = async (deviceId) => {

  const ticketId = await obterTicket(deviceId);

  return chamar({
    method: "POST",
    path: `/v1.0/devices/${deviceId}/door-lock/password-free/open-door`,
    body: { ticket_id: ticketId },
  });

};

// Só funciona em fechaduras "all-in-one WiFi" (ver comentário acima) --
// a Tuya recusa com uma mensagem própria nos outros modelos.
const trancar = async (deviceId) => {

  const ticketId = await obterTicket(deviceId);

  return chamar({
    method: "POST",
    path: `/v1.0/smart-lock/devices/${deviceId}/password-free/door-operate`,
    body: { ticket_id: ticketId, open: false },
  });

};

module.exports = {
  obterInfo,
  obterStatus,
  destrancar,
  trancar,
};
