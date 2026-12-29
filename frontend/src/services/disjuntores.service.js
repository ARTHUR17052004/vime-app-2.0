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

  // Fila de disjuntores já linkados na Tuya mas ainda sem kitnet --
  // pedido do usuário em 29/12/2026.
  listarPendentes() {
    return api("/disjuntores/pendentes");
  },

  cadastrarPendente(dados) {
    return api("/disjuntores/pendentes", {
      method: "POST",
      body: JSON.stringify(dados),
    });
  },

  removerPendente(id, motivo) {
    return api(`/disjuntores/pendentes/${id}${motivo ? `?motivo=${motivo}` : ""}`, {
      method: "DELETE",
    });
  },
};
