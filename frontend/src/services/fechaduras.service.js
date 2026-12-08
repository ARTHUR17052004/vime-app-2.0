import { api } from "./api";

export const FechaduraService = {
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
};
