const kanbanService = require("../services/kanbanService");

function handler(fn) {
  return async (req, res) => {
    try {
      const data = await fn(req);
      return res.status(200).json({ success: true, data: data ?? null });
    } catch (error) {
      return res.status(500).json({ success: false, message: error.message });
    }
  };
}

module.exports = {

  quadro: handler((req) => kanbanService.listarQuadro(req.usuario)),

  criarLista: handler((req) => kanbanService.criarLista(req.body, req.usuario)),
  atualizarLista: handler((req) => kanbanService.atualizarLista(req.params.id, req.body, req.usuario)),
  reordenarListas: handler((req) => kanbanService.reordenarListas(req.body.ids || [])),
  arquivarLista: handler((req) => kanbanService.arquivarLista(req.params.id, req.usuario)),
  copiarLista: handler((req) => kanbanService.copiarLista(req.params.id, req.usuario)),

  criarCartao: handler((req) => kanbanService.criarCartao(req.params.listaId, req.body, req.usuario)),
  obterCartao: handler((req) => kanbanService.obterCartao(req.params.id, req.usuario)),
  atualizarCartao: handler((req) => kanbanService.atualizarCartao(req.params.id, req.body, req.usuario)),
  moverCartao: handler((req) => kanbanService.moverCartao(req.params.id, req.body, req.usuario)),
  arquivarCartao: handler((req) => kanbanService.arquivarCartao(req.params.id, req.usuario)),

  listarEtiquetas: handler(() => kanbanService.listarEtiquetas()),
  criarEtiqueta: handler((req) => kanbanService.criarEtiqueta(req.body)),
  atualizarEtiqueta: handler((req) => kanbanService.atualizarEtiqueta(req.params.id, req.body)),
  excluirEtiqueta: handler((req) => kanbanService.excluirEtiqueta(req.params.id)),
  alternarEtiquetaCartao: handler((req) => kanbanService.alternarEtiquetaCartao(req.params.id, req.params.etiquetaId)),

  criarChecklist: handler((req) => kanbanService.criarChecklist(req.params.id, req.body)),
  excluirChecklist: handler((req) => kanbanService.excluirChecklist(req.params.id)),
  criarItemChecklist: handler((req) => kanbanService.criarItemChecklist(req.params.id, req.body)),
  atualizarItemChecklist: handler((req) => kanbanService.atualizarItemChecklist(req.params.id, req.body)),
  excluirItemChecklist: handler((req) => kanbanService.excluirItemChecklist(req.params.id)),

};
