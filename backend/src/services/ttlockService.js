const { chamar } = require("./ttlockClient");

/*
  Fechadura TTLock -- alternativa à Tuya (ver ttlockClient.js pro
  porquê). Diferente do tuyaFechaduraService.js, isso aqui ainda NÃO
  foi testado contra um dispositivo real (escrito em 15/12/2026,
  aguardando a fechadura + gateway chegarem e a conta de desenvolvedor
  ser aprovada) -- só os 3 endpoints abaixo (destrancar, criar senha,
  excluir senha) foram conferidos direto na documentação oficial
  (euopen.ttlock.com/doc/api/...), o resto (enums de tipo de senha,
  nomes de endpoint de listagem/status) é o padrão mais comum usado
  por bibliotecas de terceiros -- CONFERIR contra o dispositivo real
  assim que chegar, antes de confiar em produção.

  `deleteType`/`addType` = 2 em todo lugar = "via gateway" (a fechadura
  não precisa estar por perto, é isso que faltava na Tuya) -- 1 seria
  "via Bluetooth direto do celular" (só funciona perto).
*/

// Precisa da "Remote Unlock" ligada no app TTLock pras configurações
// dessa fechadura específica, senão devolve errcode -4043 (confirmado
// na doc oficial em 15/12/2026).
const destrancar = async (lockId) => {

  return chamar("/v3/lock/unlock", { lockId });

};

// Tipos de senha mais comuns usados por integrações de terceiros com a
// TTLock (A CONFIRMAR contra o dispositivo real -- não veio na doc que
// consultamos em 15/12/2026):
//   1 = permanente | 2 = por período (startDate/endDate) | 3 = única
//   (um uso só) | 4 = cíclica (dias da semana + horário)
const TIPO_SENHA = {
  permanente: 1,
  periodo: 2,
  unica: 3,
};

// Cria uma senha numérica nessa fechadura. `inicio`/`fim` (Date, só pra
// tipo "periodo") -- pra bloquear alguém depois, usa excluirSenha com o
// keyboardPwdId que essa chamada devolve (guardar no banco, igual já
// fazemos com FechaduraCredencial pra Tuya).
const criarSenha = async (lockId, { nome, tipo = "periodo", inicio, fim } = {}) => {

  const parametros = {
    lockId,
    keyboardPwdVersion: 4, // "Passcode version of latest lock is 4" -- confirmado na doc oficial.
    keyboardPwdType: TIPO_SENHA[tipo] || TIPO_SENHA.periodo,
    keyboardPwdName: nome || "VIME",
    addType: 2, // via gateway, sem precisar estar perto -- ver comentário no topo do arquivo.
  };

  if (tipo === "periodo") {
    if (!inicio || !fim) {
      throw new Error("Senha por período precisa de início e fim.");
    }
    parametros.startDate = new Date(inicio).getTime();
    parametros.endDate = new Date(fim).getTime();
  }

  const resultado = await chamar("/v3/keyboardPwd/get", parametros);

  return {
    keyboardPwdId: resultado.keyboardPwdId,
    senha: resultado.keyboardPwd, // dígitos pra passar pro inquilino/visitante.
  };

};

// Bloqueia o acesso de verdade (exclui a senha na fechadura, via
// gateway -- sem precisar estar perto). Pra "reativar" depois, não tem
// como reverter uma exclusão: cria uma senha NOVA com criarSenha.
const excluirSenha = async (lockId, keyboardPwdId) => {

  return chamar("/v3/keyboardPwd/delete", {
    lockId,
    keyboardPwdId,
    deleteType: 2,
  });

};

module.exports = {
  destrancar,
  criarSenha,
  excluirSenha,
};
