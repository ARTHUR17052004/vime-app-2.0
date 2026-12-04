import { api } from "./api";

export const KanbanService = {

  quadro() {
    return api("/kanban/quadro");
  },

  criarLista(dados) {
    return api("/kanban/listas", { method: "POST", body: JSON.stringify(dados) });
  },

  atualizarLista(id, dados) {
    return api(`/kanban/listas/${id}`, { method: "PUT", body: JSON.stringify(dados) });
  },

  reordenarListas(ids) {
    return api("/kanban/listas/reordenar", { method: "PUT", body: JSON.stringify({ ids }) });
  },

  arquivarLista(id) {
    return api(`/kanban/listas/${id}/arquivar`, { method: "POST" });
  },

  copiarLista(id) {
    return api(`/kanban/listas/${id}/copiar`, { method: "POST" });
  },

  criarCartao(listaId, dados) {
    return api(`/kanban/listas/${listaId}/cartoes`, { method: "POST", body: JSON.stringify(dados) });
  },

  obterCartao(id) {
    return api(`/kanban/cartoes/${id}`);
  },

  atualizarCartao(id, dados) {
    return api(`/kanban/cartoes/${id}`, { method: "PUT", body: JSON.stringify(dados) });
  },

  moverCartao(id, dados) {
    return api(`/kanban/cartoes/${id}/mover`, { method: "PUT", body: JSON.stringify(dados) });
  },

  arquivarCartao(id) {
    return api(`/kanban/cartoes/${id}/arquivar`, { method: "POST" });
  },

  listarEtiquetas() {
    return api("/kanban/etiquetas");
  },

  criarEtiqueta(dados) {
    return api("/kanban/etiquetas", { method: "POST", body: JSON.stringify(dados) });
  },

  atualizarEtiqueta(id, dados) {
    return api(`/kanban/etiquetas/${id}`, { method: "PUT", body: JSON.stringify(dados) });
  },

  excluirEtiqueta(id) {
    return api(`/kanban/etiquetas/${id}`, { method: "DELETE" });
  },

  alternarEtiquetaCartao(cartaoId, etiquetaId) {
    return api(`/kanban/cartoes/${cartaoId}/etiquetas/${etiquetaId}`, { method: "POST" });
  },

  criarChecklist(cartaoId, dados) {
    return api(`/kanban/cartoes/${cartaoId}/checklists`, { method: "POST", body: JSON.stringify(dados) });
  },

  excluirChecklist(id) {
    return api(`/kanban/checklists/${id}`, { method: "DELETE" });
  },

  criarItemChecklist(checklistId, dados) {
    return api(`/kanban/checklists/${checklistId}/itens`, { method: "POST", body: JSON.stringify(dados) });
  },

  atualizarItemChecklist(id, dados) {
    return api(`/kanban/checklist-itens/${id}`, { method: "PUT", body: JSON.stringify(dados) });
  },

  excluirItemChecklist(id) {
    return api(`/kanban/checklist-itens/${id}`, { method: "DELETE" });
  },

};
