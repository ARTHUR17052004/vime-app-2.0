import { api } from "./api";

export const FechaduraService = {
  listarRede() {
    return api(`/fechaduras/rede`);
  },

  statusKitnet(kitnetId) {
    return api(`/fechaduras/kitnets/${kitnetId}`);
  },

  status(deviceId) {
    return api(`/fechaduras/${deviceId}/status`);
  },

  trancar(deviceId) {
    return api(`/fechaduras/${deviceId}/trancar`, {
      method: "POST",
    });
  },

  destrancar(deviceId, senhaConfirmacao) {
    return api(`/fechaduras/${deviceId}/destrancar`, {
      method: "POST",
      body: JSON.stringify({ senhaConfirmacao }),
    });
  },

  credenciais(deviceId) {
    return api(`/fechaduras/${deviceId}/credenciais`);
  },

  excluirCredencial(deviceId, { userId, tipo, unlockSn, senhaConfirmacao }) {
    return api(`/fechaduras/${deviceId}/credenciais`, {
      method: "DELETE",
      body: JSON.stringify({ userId, tipo, unlockSn, senhaConfirmacao }),
    });
  },

  marcarAdminCredencial(deviceId, { userId, tipo, unlockSn, ehAdmin }) {
    return api(`/fechaduras/${deviceId}/credenciais/admin`, {
      method: "PATCH",
      body: JSON.stringify({ userId, tipo, unlockSn, ehAdmin }),
    });
  },

  acessos(deviceId, dias) {
    return api(`/fechaduras/${deviceId}/acessos${dias ? `?dias=${dias}` : ""}`);
  },

  alterarBloqueioCredencial(deviceId, { userId, tipo, unlockSn, bloqueado, senhaConfirmacao }) {
    return api(`/fechaduras/${deviceId}/credenciais/bloqueio`, {
      method: "PATCH",
      body: JSON.stringify({ userId, tipo, unlockSn, bloqueado, senhaConfirmacao }),
    });
  },
};
