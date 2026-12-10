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

// Gerenciador de credenciais (digitais/senhas/cartões) -- pedido do
// usuário em 09/12/2026. Testado ao vivo contra o device real:
//   - CRIAR senha temporária pela API (POST .../door-lock/temp-password)
//     NÃO funciona nesse modelo de fechadura -- a Tuya recusa com
//     "param is illegal" mesmo com a criptografia (AES-128-ECB via
//     ticket_key) feita certinho, e até com corpo propositalmente
//     quebrado dá a MESMA mensagem genérica, o que descarta erro de
//     parâmetro -- é limitação do modelo/firmware (recurso só existe
//     nas fechaduras linha "aluguel" da Tuya). Cadastro de digital/
//     senha continua precisando ser feito no teclado/leitor físico.
//   - LISTAR (GET .../smart-lock/devices/{id}/users) funciona.
//   - EXCLUIR funciona, mas não pelo endpoint "oficial" documentado
//     (.../door-lock/user-types/.../keys/... sempre devolveu "param is
//     illegal", testado com vários formatos) -- o que funcionou de
//     verdade foi POST .../opmodes/actions/cancel-allocate com
//     { user_id, unlock_list: [{ code, unlock_sn }] } (campo é "code",
//     não "dp_code" -- testado com um unlock_sn inexistente, que
//     devolveu "door lock record does not exist", confirmando o
//     formato certo).
const TIPO_PARA_CODIGO = {
  fingerprint: "unlock_fingerprint",
  password: "unlock_password",
  card: "unlock_card",
};

const CODIGO_PARA_TIPO = {
  unlock_fingerprint: "fingerprint",
  unlock_password: "password",
  unlock_card: "card",
};

// Achata a resposta da Tuya (por usuário, com unlock_detail por tipo)
// numa lista simples de credenciais -- um item por digital/senha/cartão
// cadastrado, já com o que a tela precisa pra exibir e pra excluir.
//
// Descoberta em 09/12/2026, PARTE 1: GET .../smart-lock/devices/{id}/users
// só devolve o usuário "dono" da conta Tuya linkada (user_type 50,
// "home member") -- uma senha cadastrada direto no teclado pra OUTRA
// pessoa (ex.: "Jeferson", testado ao vivo) ganha um user_id de
// verdade (não "0", esse aqui é só pros casos sem NENHUM id) mas com
// user_type 30 ("temporário"), que esse endpoint não lista. Por isso
// completamos aqui com quem aparece no histórico de acessos mas não
// veio nessa lista: o próprio evento já traz tipo/nome/userId, e o
// `status.value` do open-log É o unlock_sn.
//
// Descoberta em 09/12/2026, PARTE 2 (depois de testar excluir/bloquear
// ao vivo contra a senha do Jeferson): ter um user_id "de verdade" no
// histórico NÃO significa que dá pra gerenciar essa credencial --
// cancel-allocate (excluir) devolveu "door lock record does not
// exist" pra ela, e olhando com calma, nem toda credencial do PRÓPRIO
// admin está nesse estado "vivo" na nuvem (ex.: "Senha1" também não
// aparece em unlock_detail nem em opmodes/{user_id}, só "Dedo10"
// aparece) -- ou seja, a Tuya só rastreia de verdade ALGUMAS
// credenciais por fechadura (parece ser só a mais recente por tipo),
// o resto existe fisicamente no teclado mas é invisível/não-gerenciável
// pra API, mesmo tendo um user_id válido. O único jeito confiável de
// saber se dá pra excluir/bloquear é perguntar pra
// GET .../opmodes/{user_id} se aquele dp_code+unlock_sn específico
// ainda aparece lá -- só então marca gerenciavel:true.
const opmodeEstaAtivo = async (deviceId, userId, tipo, unlockSn) => {

  try {

    const detalhe = await chamar({
      method: "GET",
      path: `/v1.0/smart-lock/devices/${deviceId}/opmodes/${userId}`,
      query: {
        codes: "unlock_fingerprint,unlock_password,unlock_card",
        unlock_name: "",
        page_no: 1,
        page_size: 50,
      },
    });

    return (detalhe?.records || []).some(
      (registro) => CODIGO_PARA_TIPO[registro.dp_code] === tipo && Number(registro.unlock_sn) === Number(unlockSn)
    );

  } catch {

    return false;

  }

};

const listarCredenciais = async (deviceId) => {

  const result = await chamar({
    method: "GET",
    path: `/v1.0/smart-lock/devices/${deviceId}/users`,
    query: {
      codes: "unlock_fingerprint,unlock_password,unlock_card",
      page_no: 1,
      page_size: 50,
    },
  });

  const credenciais = [];

  for (const usuario of result?.records || result?.list || result || []) {
    for (const detalhe of usuario.unlock_detail || []) {
      const tipo = CODIGO_PARA_TIPO[detalhe.dp_code];
      if (!tipo) continue;
      for (const item of detalhe.unlock_list || []) {
        credenciais.push({
          tipo,
          nome: item.unlock_name || null,
          unlockSn: item.unlock_sn,
          userId: usuario.user_id,
          userType: usuario.user_type,
          nomeUsuario: usuario.nick_name || null,
          admin: !!item.admin,
          gerenciavel: true, // veio direto do /users -- Tuya rastreia de verdade.
        });
      }
    }
  }

  const jaListados = new Set(credenciais.map((c) => `${c.tipo}:${c.unlockSn}`));

  const acessos = await listarAcessos(deviceId, { dias: 90 }).catch(() => []);

  // Descoberta em 10/12/2026: o user_id que a Tuya anota num open-log
  // de SENHA não é estável -- a mesma "Senha1" (do próprio admin) já
  // apareceu com user_id "316347052" (a conta real) e, num acesso mais
  // recente, com "b4qocl" (um "balde" genérico que a Tuya usa pra
  // desbloqueio por senha sem bater com nenhum membro cadastrado --
  // nada a ver com uma pessoa específica, apesar do nome ter "pegado"
  // antes como se fosse o id do Jeferson). Só DIGITAL (fingerprint)
  // ligada à conta "home member" tem user_id estável. Por isso a
  // identidade de verdade de uma credencial é (tipo, unlockSn) -- o
  // número de série que o próprio aparelho usa (bate com
  // update_all_password/update_all_finger no status bruto do device) --
  // nunca o userId do log, que é só um palpite de qual chamada usar
  // pra conferir gerenciavel (ver opmodeEstaAtivo).
  const candidatosPorChave = new Map();

  for (const evento of acessos) {

    if (evento.tipo !== "acesso" || !evento.userId || evento.userId === "0") continue;

    const tipo = CODIGO_PARA_TIPO[evento.metodo];
    if (!tipo || evento.unlockSn === null || evento.unlockSn === undefined) continue;

    const chave = `${tipo}:${evento.unlockSn}`;
    if (jaListados.has(chave)) continue;

    if (!candidatosPorChave.has(chave)) {
      candidatosPorChave.set(chave, { tipo, unlockSn: evento.unlockSn, nome: evento.nome, userIds: new Set() });
    }
    candidatosPorChave.get(chave).userIds.add(evento.userId);

  }

  for (const item of candidatosPorChave.values()) {

    let gerenciavel = false;
    let userIdEscolhido = null;

    for (const userId of item.userIds) {
      // eslint-disable-next-line no-await-in-loop -- poucos userIds por credencial, chamadas sequenciais são aceitáveis aqui.
      if (await opmodeEstaAtivo(deviceId, userId, item.tipo, item.unlockSn)) {
        gerenciavel = true;
        userIdEscolhido = userId;
        break;
      }
    }

    if (!userIdEscolhido) userIdEscolhido = [...item.userIds][0];

    credenciais.push({
      tipo: item.tipo,
      nome: item.nome,
      unlockSn: item.unlockSn,
      userId: userIdEscolhido,
      userType: null,
      nomeUsuario: null,
      admin: false,
      gerenciavel,
    });

  }

  return credenciais;

};

// Exclui UMA credencial (digital/senha/cartão) específica. `tipo` é
// "fingerprint" | "password" | "card" -- mesmos valores que
// listarCredenciais devolve, pra tela só repassar o que recebeu.
const excluirCredencial = async (deviceId, { userId, tipo, unlockSn }) => {

  const codigo = TIPO_PARA_CODIGO[tipo];

  if (!codigo) {
    throw new Error(`Tipo de credencial desconhecido: ${tipo}.`);
  }

  return chamar({
    method: "POST",
    path: `/v1.0/smart-lock/devices/${deviceId}/opmodes/actions/cancel-allocate`,
    body: {
      user_id: userId,
      unlock_list: [{ code: codigo, unlock_sn: unlockSn }],
    },
  });

};

// DESCARTADO em 10/12/2026 depois de testar ao vivo duas vezes:
// PUT .../users/{user_id}/schedule (janela de validade por usuário)
// devolve success:true mas NÃO tem efeito nenhum nesse modelo/firmware
// -- testado contra a senha do Jeferson (user_type 30, não rastreado
// pela Tuya) o teclado continuou aceitando a senha depois do
// "bloqueio", e testado contra o Dedo10 (fingerprint do próprio
// admin, user_type 10/rastreado de verdade) o campo `phase` em
// GET .../opmodes/{user_id} nunca saiu de 1 (normal) nem durante o
// bloqueio nem depois, e a chamada de reverter ainda devolveu erro
// ("undefined exception", código 2329). Ou seja, essa fechadura
// simplesmente ignora o schedule -- não é feature desse modelo/
// categoria ("jtmspro"). Por isso ativar/desativar acesso de usuário
// virou só anotação no banco (ver alterarStatusAcesso no controller),
// sem chamada nenhuma pra Tuya: o cadastro/remoção de verdade de
// digital e senha só existe fisicamente no teclado da fechadura.

// Histórico de acessos -- pedido do usuário em 09/12/2026 ("o sistema
// já disponibiliza essas informações, só quero que as traga pro
// sistema"). Junta dois endpoints da Tuya num só feed, do mais recente
// pro mais antigo:
//   - open-logs: um evento por destravamento/tentativa (digital/senha/
//     cartão/app/remoto), SEMPRE pede start_time/end_time (em ms).
//   - alarm-logs: alarmes (ex.: "wrong_password", coação) -- não aceita
//     intervalo de tempo, só paginação.
// Testado ao vivo: aqui já apareceu digital usada (ex.: "Dedo10") com
// user_id "0" e nick_name vazio -- são digitais cadastradas DIRETO no
// leitor físico, sem nunca ter sido sincronizadas como "usuário" da
// Tuya (por isso listarCredenciais não mostra elas: não tem user_id de
// verdade pra gerenciar/excluir por aqui, só aparecem no histórico).
const DIAS_PADRAO_ACESSOS = 30;

const listarAcessos = async (deviceId, { dias = DIAS_PADRAO_ACESSOS } = {}) => {

  const agora = Date.now();
  const desde = agora - dias * 24 * 60 * 60 * 1000;

  const [aberturas, alarmes] = await Promise.all([
    chamar({
      method: "GET",
      path: `/v1.1/devices/${deviceId}/door-lock/open-logs`,
      query: { page_no: 1, page_size: 50, start_time: desde, end_time: agora },
    }).catch(() => ({ logs: [] })),
    chamar({
      method: "GET",
      path: `/v1.1/devices/${deviceId}/door-lock/alarm-logs`,
      query: { page_no: 1, page_size: 50 },
    }).catch(() => ({ records: [] })),
  ]);

  const eventos = [];

  for (const log of aberturas?.logs || []) {
    // `status.value` nos destravamentos por digital/senha/cartão É o
    // unlock_sn da credencial usada (confirmado comparando com o
    // unlock_sn real de "Dedo10"/"Senha1") -- usado por listarCredenciais
    // pra completar credenciais que não aparecem em GET .../users.
    const unlockSnNumerico = Number(log.status?.value);
    eventos.push({
      tipo: "acesso",
      metodo: log.status?.code || null,
      nome: log.unlock_name || null,
      userId: log.user_id || null,
      unlockSn: Number.isFinite(unlockSnNumerico) ? unlockSnNumerico : null,
      gerenciavel: log.user_id && log.user_id !== "0",
      quando: log.update_time ? new Date(log.update_time).toISOString() : null,
    });
  }

  for (const registro of alarmes?.records || []) {
    const status = Array.isArray(registro.status) ? registro.status[0] : registro.status;
    eventos.push({
      tipo: "alarme",
      metodo: status?.code || null,
      valor: status?.value || null,
      nome: null,
      userId: null,
      gerenciavel: false,
      quando: registro.update_time ? new Date(registro.update_time).toISOString() : null,
    });
  }

  eventos.sort((a, b) => new Date(b.quando) - new Date(a.quando));

  return eventos;

};

module.exports = {
  obterInfo,
  obterStatus,
  destrancar,
  trancar,
  listarCredenciais,
  excluirCredencial,
  listarAcessos,
};
