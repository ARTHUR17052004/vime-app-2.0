import { api } from "./api";

export const SerasaService = {

  obterConfiguracao() {
    return api("/serasa/config");
  },

  atualizarConfiguracao(dados) {
    return api("/serasa/config", {
      method: "PUT",
      body: JSON.stringify(dados),
    });
  },

  historico() {
    return api("/serasa/historico");
  },

  candidatos() {
    return api("/serasa/candidatos");
  },

};
