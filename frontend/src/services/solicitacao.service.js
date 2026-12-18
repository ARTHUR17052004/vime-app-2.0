import { api } from "./api";
import { API_URL } from "../config/api";

export const SolicitacaoService = {

  listar() {
    return api("/solicitacoes");
  },

  buscar(id) {
    return api(`/solicitacoes/${id}`);
  },

  criar(dados) {
    return api("/solicitacoes", {
      method: "POST",
      body: JSON.stringify(dados),
    });
  },

  atualizar(id, dados) {
    return api(`/solicitacoes/${id}`, {
      method: "PUT",
      body: JSON.stringify(dados),
    });
  },

  responderAprovacao(id, resposta) {
    return api(`/solicitacoes/${id}/aprovacao`, {
      method: "PUT",
      body: JSON.stringify({ resposta }),
    });
  },

  excluir(id) {
    return api(`/solicitacoes/${id}`, {
      method: "DELETE",
    });
  },

  listarMensagens(id) {
    return api(`/solicitacoes/${id}/mensagens`);
  },

  enviarMensagem(id, dados) {
    return api(`/solicitacoes/${id}/mensagens`, {
      method: "POST",
      body: JSON.stringify(dados),
    });
  },

  obterConfigAprovador() {
    return api("/solicitacoes/configuracao-aprovador");
  },

  definirAprovador(usuarioId) {
    return api("/solicitacoes/configuracao-aprovador", {
      method: "PUT",
      body: JSON.stringify({ usuarioId }),
    });
  },

  // Zelador dá baixa num produto só (foto/vídeo tirado na hora) -- ver
  // SolicitacaoItemModal.jsx.
  concluirItem(id, index, dados) {
    return api(`/solicitacoes/${id}/itens/${index}/concluir`, {
      method: "PATCH",
      body: JSON.stringify(dados),
    });
  },

  // Endereço de UMA mídia (foto/vídeo) de um produto só -- precisa de
  // Authorization, então não dá pra usar direto num <img src>/<video
  // src> (ver MidiaRemota.jsx, mesmo padrão de VistoriaService.midiaUrl).
  midiaItemUrl(id, index) {
    return `${API_URL}/solicitacoes/${id}/itens/${index}/midia`;
  },

};
