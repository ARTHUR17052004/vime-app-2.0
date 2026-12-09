"use client";

import { useState } from "react";

// Liberar devolve o acesso físico de verdade pra quem usa essa
// digital/senha -- por isso pede senha, igual o Destrancar/Excluir.
// Bloquear é a direção segura/reversível (só tira o acesso) e não
// passa por aqui -- ver exigirConfirmacaoLiberarCredencialFechadura
// no backend.
export default function LiberarCredencialFechaduraModal({ isOpen, credencial, onClose, onConfirmar }) {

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

      setErro(err.message || "Erro ao liberar o acesso.");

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
          Confirmar liberação de acesso
        </h3>

        <p className="text-sm text-[var(--text-muted)]">
          Isso devolve o acesso de &quot;{credencial.nome || "essa credencial"}&quot; na fechadura agora mesmo. Digite sua senha pra confirmar.
        </p>

        <div>
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            Sua senha
          </label>
          <input
            type="password"
            name="senhaConfirmacaoLiberarCredencialFechadura"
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
            {enviando ? "Liberando..." : "Liberar acesso"}
          </button>

        </div>

      </form>

    </div>

  );
}
