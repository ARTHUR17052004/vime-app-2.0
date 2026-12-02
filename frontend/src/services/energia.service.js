import { api } from "./api";

export const EnergiaService = {
  listarRede() {
    return api("/energia/rede");
  },

  statusKitnet(kitnetId) {
    return api(`/energia/kitnets/${kitnetId}`);
  },
};
