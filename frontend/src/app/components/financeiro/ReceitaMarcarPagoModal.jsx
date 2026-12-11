"use client";

import { useState } from "react";

// Antes "Marcar Pago" gravava sempre a data/hora exata do clique como
// dataPagamento (new Date().toISOString() em financeiro/page.js) -- certo
// pra quem recebe e já marca na hora, mas baixa manual (dinheiro na mão,
// PIX de dias atrás só lançado agora etc.) ficava com a data errada, e os
// relatórios que somam "Recebido no Mês"/Fluxo de Caixa usam justamente
// essa data (não o vencimento) pra decidir em que mês o valor entra.
// Pedido do usuário em 11/12/2026: deixar escolher a data de verdade.
export default function ReceitaMarcarPagoModal({ isOpen, onClose, receita, onConfirmar }) {

  const hoje = new Date().toISOString().split("T")[0];

  const [dataPagamento, setDataPagamento] = useState(hoje);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  if (!isOpen || !receita) return null;

  const nomeInquilino =
    receita.inquilino?.nome || receita.contrato?.inquilino?.nome || receita.pagadorNome || null;

  const fechar = () => {
    setDataPagamento(hoje);
    setErro("");
    onClose?.();
  };

  const confirmar = async (e) => {

    e.preventDefault();

    if (!dataPagamento) {
      setErro("Escolha a data em que o pagamento foi recebido.");
      return;
    }

    setErro("");
    setEnviando(true);

    try {

      await onConfirmar?.(receita.id, dataPagamento);

      fechar();

    } catch (err) {

      setErro(err.message || "Erro ao marcar como pago.");

    } finally {

      setEnviando(false);

    }

  };

  return (

    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">

      <form
        onSubmit={confirmar}
        autoComplete="off"
        className="w-full max-w-md rounded-2xl border border-emerald-500/30 bg-[var(--surface)] p-7 space-y-5"
      >

        <h3 className="text-xl font-bold text-emerald-400">
          Marcar como Pago
        </h3>

        <p className="text-sm text-[var(--text-muted)]">
          Você está marcando &quot;{receita.descricao}&quot;
          {nomeInquilino ? <> de <strong className="text-[var(--text)]">{nomeInquilino}</strong></> : ""}
          {" "}(R$ {Number(receita.valor).toFixed(2)}) como paga.
          Escolha a data em que o pagamento foi recebido de verdade (não
          precisa ser hoje) -- é essa data que entra nos relatórios
          financeiros (Recebido no Mês, Fluxo de Caixa).
        </p>

        <div>
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            Data de recebimento
          </label>
          <input
            type="date"
            name="dataPagamentoMarcarPago"
            autoFocus
            value={dataPagamento}
            onChange={(e) => setDataPagamento(e.target.value)}
            className="border border-[var(--border-token)] bg-[var(--surface-2)] text-[var(--text)] rounded-xl p-3 w-full"
          />
        </div>

        {erro && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-400">
            {erro}
          </div>
        )}

        <div className="flex justify-end gap-3">

          <button
            type="button"
            onClick={fechar}
            className="px-5 py-2.5 rounded-xl border border-[var(--border-token)] text-[var(--text-muted)]"
          >
            Cancelar
          </button>

          <button
            type="submit"
            disabled={enviando}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white font-semibold disabled:opacity-60"
          >
            {enviando ? "Salvando..." : "Marcar como Pago"}
          </button>

        </div>

      </form>

    </div>

  );
}
