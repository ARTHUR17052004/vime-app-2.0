import { api } from "./api";

export const AssistenteService = {

  chat({ conversaId, mensagem }) {

    return api("/assistente/chat", {
      method: "POST",
      body: JSON.stringify({ conversaId, mensagem }),
    });

  },

  listarConversas(busca) {

    const params = new URLSearchParams();
    if (busca) params.set("busca", busca);

    const query = params.toString();

    return api(`/assistente/conversas${query ? `?${query}` : ""}`);

  },

  buscarConversa(id) {

    return api(`/assistente/conversas/${id}`);

  },

  excluirConversa(id) {

    return api(`/assistente/conversas/${id}`, { method: "DELETE" });

  },

};
