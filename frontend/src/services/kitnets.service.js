import { api } from "./api";

export const KitnetService = {
  listar() {
    return api("/kitnets");
  },

  buscar(id) {
    return api(`/kitnets/${id}`);
  },

  criar(dados) {
    return api("/kitnets", {
      method: "POST",
      body: JSON.stringify(dados),
    });
  },

  atualizar(id, dados) {
    return api(`/kitnets/${id}`, {
      method: "PUT",
      body: JSON.stringify(dados),
    });
  },

  excluir(id, dados) {
    return api(`/kitnets/${id}`, {
      method: "DELETE",
      body: dados ? JSON.stringify(dados) : undefined,
    });
  },

  reajustarEmMassa(dados) {
    return api("/kitnets/reajuste-em-massa", {
      method: "POST",
      body: JSON.stringify(dados),
    });
  },
};