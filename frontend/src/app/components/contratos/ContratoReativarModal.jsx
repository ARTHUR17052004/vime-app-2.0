"use client";

import { useEffect, useState } from "react";

import { ContratoService } from "@/services/contratos.service";

// Reverso do "Encerrar Contrato" (ver backend contratoService.reativar) --
// pedido do usuário em 21/12/2026, depois de precisar reverter dois
// contratos na mão no banco porque esse botão não existia mais (editar
// o Status direto na tela foi tirado em 23/11/2026 por pular a cascata
// de kitnet/inquilino). Mesmo padrão de senha obrigatória do
// ContratoAditivoModal.jsx -- sem motivo, já que reativar não precisa
// de justificativa, só confirmação.
export default function ContratoReativarModal({
  aberto,
  contrato,
  onFechar,
  onSalvo,
}) {

  const [senha, setSenha] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [sucesso, setSucesso] = useState("");

  useEffect(() => {
    if (!aberto || !contrato) return;
    setSenha("");
    setErro("");
    setSucesso("");
  }, [aberto, contrato]);

  if (!aberto || !contrato) return null;

  async function salvar(e) {

    e.preventDefault();

    setErro("");
    setSucesso("");

    if (!senha) {
      setErro("Digite sua senha pra confirmar.");
      return;
    }

    setSalvando(true);

    try {

      await ContratoService.reativar(contrato.id, senha);

      setSucesso("Pronto -- contrato reativado, kitnet reocupada e inquilino reativado.");

      onSalvo?.();

    } catch (err) {

      setErro(err?.message || "Não foi possível reativar o contrato. Tenta de novo.");

    } finally {

      setSalvando(false);

    }

  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4">

      <form
        onSubmit={salvar}
        autoComplete="off"
        className="w-full max-w-md rounded-2xl border border-[var(--border-token)] bg-[var(--surface)] p-7 space-y-5"
      >

        <div>
          <h3 className="text-xl font-bold text-[var(--text)]">
            Reativar Contrato
          </h3>
          <p className="mt-1 text-sm text-[var(--text-subtle)]">
            {contrato.inquilino?.nome || contrato.inquilinoNome || "Contrato"} -- volta a ficar Ativo, a kitnet é reocupada e o inquilino reativado.
          </p>
        </div>

        <div>
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            Sua senha
          </label>
          <input
            type="password"
            autoComplete="new-password"
            autoFocus
            value={senha}
            onChange={(e) => setSenha(e.target.value)}
            className="border border-[var(--border-token)] bg-[var(--surface-2)] text-[var(--text)] rounded-xl p-3 w-full"
          />
        </div>

        {erro && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-400">
            {erro}
          </div>
        )}

        {sucesso && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-400">
            {sucesso}
          </div>
        )}

        <div className="flex justify-end gap-3">

          <button
            type="button"
            onClick={onFechar}
            className="px-5 py-2.5 rounded-xl border border-[var(--border-token)] text-[var(--text-muted)]"
          >
            {sucesso ? "Fechar" : "Cancelar"}
          </button>

          {!sucesso && (
            <button
              type="submit"
              disabled={salvando}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white font-semibold disabled:opacity-60"
            >
              {salvando ? "Reativando..." : "Reativar"}
            </button>
          )}

        </div>

      </form>

    </div>
  );
}
