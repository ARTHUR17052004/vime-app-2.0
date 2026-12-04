import { api } from "./api";

export const AgendaService = {

  eventos(inicio, fim) {
    return api(`/agenda/eventos?inicio=${inicio}&fim=${fim}`);
  },

  notas(inicio, fim) {
    return api(`/agenda/notas?inicio=${inicio}&fim=${fim}`);
  },

  criarNota(dados) {
    return api("/agenda/notas", {
      method: "POST",
      body: JSON.stringify(dados),
    });
  },

  atualizarNota(id, dados) {
    return api(`/agenda/notas/${id}`, {
      method: "PUT",
      body: JSON.stringify(dados),
    });
  },

  excluirNota(id) {
    return api(`/agenda/notas/${id}`, { method: "DELETE" });
  },

};
