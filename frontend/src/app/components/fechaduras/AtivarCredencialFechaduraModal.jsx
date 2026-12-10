"use client";

import { useState } from "react";

// Ativar aqui é só o sistema REGISTRAR que esse acesso deveria estar
// liberado -- testado ao vivo em 10/12/2026 que essa fechadura não tem
// nenhum jeito real de criar/revogar senha pela nuvem (API responde
// sucesso mas nunca chega no aparelho, ver tuyaFechaduraService.js).
// Por isso pede senha de confirmação (é a direção que "dá acesso"),
// mas a ação de verdade (cadastrar a digital/senha nova) precisa ser
// feita fisicamente no teclado ANTES de marcar como ativo aqui.
export default function AtivarCredencialFechaduraModal({ isOpen, credencial, onClose, onConfirmar }) {

  const [senhaConfirmacao, setSenhaConfirmacao] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  if (!isOpen || !credencial) return null;

  const fechar = () => {
    setSenhaConfirmacao("");
    setErro("");
    onClose?.();
  };

  const confirmar = async (e) => {

    e.preventDefault();

    if (!senhaConfirmacao) {
      setErro("Digite sua senha pra confirmar.");
      return;
    }

    setErro("");
    setEnviando(true);

    try {

      await onConfirmar?.(senhaConfirmacao);

      fechar();

    } catch (err) {

      setErro(err.message || "Erro ao ativar o acesso.");

    } finally {

      setEnviando(false);

    }

  };

  return (

    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">

      <form
        onSubmit={confirmar}
        autoComplete="off"
        className="w-full max-w-md rounded-2xl border border-amber-500/30 bg-[var(--surface)] p-7 space-y-5"
      >

        <h3 className="text-xl font-bold text-amber-400">
          Confirmar ativação de acesso
        </h3>

        <p className="text-sm text-[var(--text-muted)]">
          Isso marca &quot;{credencial.nome || "essa credencial"}&quot; como ativa no sistema. Confirme que a digital/senha JÁ foi recadastrada fisicamente no teclado da fechadura antes de ativar -- o sistema não consegue fazer esse cadastro remotamente. Digite sua senha pra confirmar.
        </p>

        <div>
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            Sua senha
          </label>
          <input
            type="password"
            name="senhaConfirmacaoAtivarCredencialFechadura"
            autoComplete="new-password"
            autoFocus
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
            className="px-5 py-2.5 rounded-xl bg-amber-600 text-white font-semibold disabled:opacity-60"
          >
            {enviando ? "Ativando..." : "Ativar acesso"}
          </button>

        </div>

      </form>

    </div>

  );
}
