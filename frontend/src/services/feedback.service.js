import { api } from "./api";

export const FeedbackService = {

  listar() {
    return api("/feedbacks");
  },

  atualizarStatus(id, status) {
    return api(`/feedbacks/${id}/status`, {
      method: "PUT",
      body: JSON.stringify({ status }),
    });
  },

  excluir(id, senhaConfirmacao) {
    return api(`/feedbacks/${id}`, {
      method: "DELETE",
      body: JSON.stringify({ senhaConfirmacao }),
    });
  },

  gerarQrCode(kitnetId) {
    return api(`/feedbacks/kitnets/${kitnetId}/qrcode`);
  },

};
