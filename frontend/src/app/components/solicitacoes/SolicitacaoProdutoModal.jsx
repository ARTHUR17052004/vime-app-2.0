"use client";

import { useEffect, useState } from "react";

import Modal from "../ui/Modal";
import Button from "../ui/Button";
import Input from "../ui/Input";
import Textarea from "../ui/Textarea";
import { ordenarPorNumero } from "../../../utils/ordenarKitnets";

// Mesmo sentinel de SolicitacaoForm/VistoriaForm -- "Geral" (sem
// residência/kitnet específica desse produto).
const GERAL = "GERAL";

function formularioVazio() {
  return {
    produto: "",
    descricao: "",
    quantidade: "",
    valorUnitario: "",
    valorDesconto: "",
    centroCustoId: "",
    unidadeId: "",
    kitnetId: "",
  };
}

function formatarMoeda(valor) {
  return (Number(valor) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Pedido do usuário em 18/12/2026: o cadastro de cada produto (nome,
// descrição, quantidade, valor unitário, desconto, centro de custo e
// os totais calculados) vira um popup à parte, não fica mais solto na
// tela de Solicitações -- a tela principal só lista os produtos já
// adicionados (ver SolicitacaoForm.jsx).
export default function SolicitacaoProdutoModal({
  open,
  onClose,
  onSalvar,
  itemEditando,
  centrosCusto = [],
  unidades = [],
  kitnets = [],
}) {

  const [form, setForm] = useState(formularioVazio());

  useEffect(() => {

    if (!open) return;

    // eslint-disable-next-line react-hooks/set-state-in-effect
    setForm(
      itemEditando
        ? {
            produto: itemEditando.produto || "",
            descricao: itemEditando.descricao || "",
            quantidade: itemEditando.quantidade ?? "",
            valorUnitario: itemEditando.valorUnitario ?? "",
            valorDesconto: itemEditando.valorDesconto ?? "",
            centroCustoId: itemEditando.centroCustoId || "",
            unidadeId: itemEditando.unidadeId || "",
            kitnetId: itemEditando.kitnetId || "",
          }
        : formularioVazio()
    );

  }, [open, itemEditando]);

  function alterarCampo(e) {
    setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  }

  // Trocar a Residência limpa a Kitnet escolhida -- mesmo padrão de
  // SolicitacaoForm/VistoriaForm/ContratoForm, pra nunca deixar uma
  // Kitnet de outra Residência selecionada por engano.
  function alterarUnidade(e) {
    const unidadeId = e.target.value;
    setForm((prev) => ({
      ...prev,
      unidadeId,
      kitnetId: unidadeId === GERAL || unidadeId === "" ? "" : prev.kitnetId,
    }));
  }

  const kitnetsDaUnidade = ordenarPorNumero(
    kitnets.filter((kitnet) => kitnet.unidadeId === form.unidadeId)
  );

  const valorProdutos = (Number(form.quantidade) || 0) * (Number(form.valorUnitario) || 0);
  const valorTotal = valorProdutos - (Number(form.valorDesconto) || 0);

  function confirmar() {

    if (!form.produto.trim()) {
      alert("Informe o produto.");
      return;
    }

    const centroCusto = centrosCusto.find((c) => c.id === form.centroCustoId);
    const unidade = unidades.find((u) => u.id === form.unidadeId);
    const kitnet = kitnets.find((k) => k.id === form.kitnetId);

    onSalvar({
      // Baixa do zelador (ver SolicitacaoItemModal.jsx) -- editar um
      // produto aqui (Pencil na lista) não pode apagar "feito" de quem
      // já tinha sido concluído.
      concluido: itemEditando?.concluido || false,
      concluidoPor: itemEditando?.concluidoPor || null,
      concluidoEm: itemEditando?.concluidoEm || null,
      midiaTipo: itemEditando?.midiaTipo || null,
      produto: form.produto.trim(),
      descricao: form.descricao.trim(),
      quantidade: Number(form.quantidade) || 0,
      valorUnitario: Number(form.valorUnitario) || 0,
      valorProdutos,
      valorDesconto: Number(form.valorDesconto) || 0,
      valorTotal,
      centroCustoId: form.centroCustoId || null,
      centroCustoNome: centroCusto?.nome || null,
      // Pra qual residência/kitnet esse produto específico é -- usado
      // pelo zelador na hora de dar baixa (ver SolicitacaoItemModal.jsx,
      // título "Produto - Residência - Kitnet"). Opcional, mesmo padrão
      // do vínculo unidade/kitnet lá em cima da solicitação inteira.
      unidadeId: form.unidadeId && form.unidadeId !== GERAL ? form.unidadeId : null,
      unidadeNome: form.unidadeId && form.unidadeId !== GERAL ? unidade?.nome || null : null,
      kitnetId: form.kitnetId ? form.kitnetId : null,
      kitnetNumero: form.kitnetId ? kitnet?.numero || null : null,
    });

    onClose();

  }

  const input = `
    w-full
    rounded-xl
    border
    border-[var(--border-token)]
    bg-[var(--surface-2)]
    px-4
    py-3
    text-[var(--text)]
    placeholder:text-[var(--text-faint)]
    outline-none
    focus:border-emerald-500
  `;

  return (

    <Modal
      open={open}
      onClose={onClose}
      title={itemEditando ? "Editar Produto" : "Adicionar Produto"}
      size="md"
      closeOnOverlay={false}
      footer={
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
          <Button type="button" variant="secondary" className="w-full sm:w-auto" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="button" className="w-full sm:w-auto" onClick={confirmar}>
            {itemEditando ? "Salvar" : "Adicionar"}
          </Button>
        </div>
      }
    >

      <div className="space-y-6">

        <div className="grid sm:grid-cols-2 gap-6">

          <div>

            <label className="block text-sm font-semibold text-[var(--text-muted)] mb-2">
              Produto <span className="text-red-400">*</span>
            </label>

            <Input
              name="produto"
              value={form.produto}
              onChange={alterarCampo}
              placeholder="Ex.: Tomada"
              className={input}
            />

          </div>

          <div>

            <label className="block text-sm font-semibold text-[var(--text-muted)] mb-2">
              Centro de Custo
            </label>

            <select
              name="centroCustoId"
              value={form.centroCustoId}
              onChange={alterarCampo}
              className={input}
            >
              <option value="">Selecione (opcional)</option>
              {centrosCusto.map((c) => (
                <option key={c.id} value={c.id}>{c.nome}</option>
              ))}
            </select>

          </div>

        </div>

        <div className="grid sm:grid-cols-2 gap-6">

          <div>

            <label className="block text-sm font-semibold text-[var(--text-muted)] mb-2">
              Residência
            </label>

            <select
              name="unidadeId"
              value={form.unidadeId}
              onChange={alterarUnidade}
              className={input}
            >
              <option value="">Selecione (opcional)</option>
              {unidades.map((u) => (
                <option key={u.id} value={u.id}>{u.nome}</option>
              ))}
            </select>

          </div>

          <div>

            <label className="block text-sm font-semibold text-[var(--text-muted)] mb-2">
              Kitnet
            </label>

            <select
              name="kitnetId"
              value={form.kitnetId}
              onChange={alterarCampo}
              disabled={!form.unidadeId}
              className={`${input} disabled:opacity-50`}
            >
              <option value="">Selecione (opcional)</option>
              {kitnetsDaUnidade.map((k) => (
                <option key={k.id} value={k.id}>{k.numero}</option>
              ))}
            </select>

          </div>

        </div>

        <div>

          <label className="block text-sm font-semibold text-[var(--text-muted)] mb-2">
            Descrição
          </label>

          <Textarea
            rows={3}
            name="descricao"
            value={form.descricao}
            onChange={alterarCampo}
            placeholder="Descrição complementar..."
            className={`${input} resize-none`}
          />

        </div>

        <div className="grid sm:grid-cols-2 gap-6">

          <div>

            <label className="block text-sm font-semibold text-[var(--text-muted)] mb-2">
              Quantidade
            </label>

            <Input
              type="number"
              step="1"
              min="0"
              name="quantidade"
              value={form.quantidade}
              onChange={alterarCampo}
              placeholder="Qtde"
              className={input}
            />

          </div>

          <div>

            <label className="block text-sm font-semibold text-[var(--text-muted)] mb-2">
              Valor Unitário (R$)
            </label>

            <Input
              type="number"
              step="0.01"
              min="0"
              name="valorUnitario"
              value={form.valorUnitario}
              onChange={alterarCampo}
              placeholder="0,00"
              className={input}
            />

          </div>

        </div>

        <div className="grid sm:grid-cols-3 gap-6">

          <div>

            <label className="block text-sm font-semibold text-[var(--text-muted)] mb-2">
              Valor Produtos (R$)
            </label>

            <Input
              readOnly
              value={formatarMoeda(valorProdutos)}
              className={`${input} bg-[var(--surface-3)]`}
            />

          </div>

          <div>

            <label className="block text-sm font-semibold text-[var(--text-muted)] mb-2">
              Valor Desconto (R$)
            </label>

            <Input
              type="number"
              step="0.01"
              min="0"
              name="valorDesconto"
              value={form.valorDesconto}
              onChange={alterarCampo}
              placeholder="0,00"
              className={input}
            />

          </div>

          <div>

            <label className="block text-sm font-semibold text-[var(--text-muted)] mb-2">
              Valor Total (R$)
            </label>

            <Input
              readOnly
              value={formatarMoeda(valorTotal)}
              className={`${input} bg-[var(--surface-3)] font-semibold text-emerald-400`}
            />

          </div>

        </div>

      </div>

    </Modal>

  );

}
