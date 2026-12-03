"use client";

import { useState } from "react";

// Mesma trava de senha+motivo que ReceitaExcluirModal.jsx usa --
// negativar o inquilino no Serasa também dispara aviso "NEGATIVAÇÃO NO
// SERASA" pra equipe inteira (ver permissaoMiddleware.exigirConfirmacaoSerasa).
// Ainda não existe contrato/API real com a Serasa (pedido do usuário em
// 03/12/2026): isso só registra a decisão aqui dentro, pronta pro envio
// manual por enquanto.
export default function ReceitaSerasaModal({ isOpen, onClose, receita, onConfirmar }) {

  const [motivoSerasa, setMotivoSerasa] = useState("");
  const [taxaServicoSerasa, setTaxaServicoSerasa] = useState("");
  const [senhaConfirmacao, setSenhaConfirmacao] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  if (!isOpen || !receita) return null;

  const nomeInquilino =
    receita.inquilino?.nome || receita.contrato?.inquilino?.nome || receita.pagadorNome || null;

  const fechar = () => {
    setMotivoSerasa("");
    setTaxaServicoSerasa("");
    setSenhaConfirmacao("");
    setErro("");
    onClose?.();
  };

  const confirmar = async (e) => {

    e.preventDefault();

    if (!motivoSerasa.trim()) {
      setErro("Digite o motivo da negativação.");
      return;
    }

    if (taxaServicoSerasa === "" || Number(taxaServicoSerasa) < 0) {
      setErro("Digite quanto foi cobrado pelo serviço de negativação (0 se não cobrou nada).");
      return;
    }

    if (!senhaConfirmacao) {
      setErro("Digite sua senha pra confirmar.");
      return;
    }

    setErro("");
    setEnviando(true);

    try {

      await onConfirmar?.(receita.id, {
        motivoSerasa,
        taxaServicoSerasa: Number(taxaServicoSerasa),
        senhaConfirmacao,
      });

      fechar();

    } catch (err) {

      setErro(err.message || "Erro ao enviar ao Serasa.");

    } finally {

      setEnviando(false);

    }

  };

  return (

    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">

      <form
        onSubmit={confirmar}
        autoComplete="off"
        className="w-full max-w-md rounded-2xl border border-purple-500/30 bg-[var(--surface)] p-7 space-y-5"
      >

        <h3 className="text-xl font-bold text-purple-400">
          Enviar ao Serasa
        </h3>

        <p className="text-sm text-[var(--text-muted)]">
          Você está marcando "{receita.descricao}"
          {nomeInquilino ? <> de <strong className="text-[var(--text)]">{nomeInquilino}</strong></> : ""}
          {" "}(R$ {Number(receita.valor).toFixed(2)}) para negativação no Serasa.
          O sistema ainda não tem integração automática com a Serasa -- isso
          só registra a decisão aqui dentro, pronta pra você enviar manualmente.
          Digite o motivo e sua senha pra confirmar -- vai gerar um aviso pra
          equipe.
        </p>

        <div>
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            Motivo da negativação
          </label>
          <input
            type="text"
            name="motivoSerasaReceita"
            autoComplete="off"
            autoFocus
            value={motivoSerasa}
            onChange={(e) => setMotivoSerasa(e.target.value)}
            placeholder="Ex.: inquilino não pagou após X dias de atraso..."
            className="border border-[var(--border-token)] bg-[var(--surface-2)] text-[var(--text)] rounded-xl p-3 w-full"
          />
        </div>

        <div>
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            Taxa de serviço cobrada pela negativação (R$)
          </label>
          <input
            type="number"
            min="0"
            step="0.01"
            name="taxaServicoSerasaReceita"
            autoComplete="off"
            value={taxaServicoSerasa}
            onChange={(e) => setTaxaServicoSerasa(e.target.value)}
            placeholder="Ex.: 15.00 (0 se não cobrou nada)"
            className="border border-[var(--border-token)] bg-[var(--surface-2)] text-[var(--text)] rounded-xl p-3 w-full"
          />
        </div>

        <div>
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            Sua senha
          </label>
          <input
            type="password"
            name="senhaConfirmacaoSerasaReceita"
            autoComplete="new-password"
            value={senhaConfirmacao}
            onChange={(e) => setSenhaConfirmacao(e.target.value)}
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
            className="px-5 py-2.5 rounded-xl bg-purple-600 text-white font-semibold disabled:opacity-60"
          >
            {enviando ? "Enviando..." : "Enviar ao Serasa"}
          </button>

        </div>

      </form>

    </div>

  );
}
