import { api } from "./api";

// Rota pública (QR Code da kitnet) -- sem login, mas usa o mesmo
// helper `api()` (ele só manda o header de sessão se existir um token).
export const FeedbackPublicoService = {

  buscarKitnet(kitnetId) {
    return api(`/feedback-publico/kitnets/${kitnetId}`);
  },

  enviar(kitnetId, dados) {
    return api(`/feedback-publico/kitnets/${kitnetId}`, {
      method: "POST",
      body: JSON.stringify(dados),
    });
  },

};
