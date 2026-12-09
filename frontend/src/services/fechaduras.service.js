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
};
