import { api } from "./api";

export const DisjuntorService = {
  status(deviceId) {
    return api(`/disjuntores/${deviceId}/status`);
  },

  ligar(deviceId) {
    return api(`/disjuntores/${deviceId}/ligar`, {
      method: "POST",
    });
  },

  desligar(deviceId, senhaConfirmacao) {
    return api(`/disjuntores/${deviceId}/desligar`, {
      method: "POST",
      body: JSON.stringify({ senhaConfirmacao }),
    });
  },
};
