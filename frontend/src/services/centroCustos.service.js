import { api } from "./api";

export const CentroCustoService = {

  listar() {
    return api("/centros-custo");
  },

  criar(dados) {
    return api("/centros-custo", {
      method: "POST",
      body: JSON.stringify(dados),
    });
  },

  atualizar(id, dados) {
    return api(`/centros-custo/${id}`, {
      method: "PUT",
      body: JSON.stringify(dados),
    });
  },

  remover(id) {
    return api(`/centros-custo/${id}`, {
      method: "DELETE",
    });
  },

};
