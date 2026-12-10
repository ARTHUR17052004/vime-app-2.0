"use client";

/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useState } from "react";

import { ContratoService } from "@/services/contratos.service";

// Botão manual de Aditivo de valor (pedido do usuário em 10/12/2026,
// clarificado como "Botão manual" -- nunca dispara sozinho ao editar o
// contrato). Gera um documento de aditivo e manda pra assinatura na
// Clicksign, já atualizando o valor do aluguel do contrato. Mesmo
// padrão de senha obrigatória do AjustarVencimentoModal.jsx.
export default function ContratoAditivoModal({
  aberto,
  contrato,
  onFechar,
  onSalvo,
}) {

  const [valorNovo, setValorNovo] = useState("");
  const [senha, setSenha] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [sucesso, setSucesso] = useState("");

  useEffect(() => {
    if (!aberto || !contrato) return;
    setValorNovo(String(contrato.valorAluguel || ""));
    setSenha("");
    setErro("");
    setSucesso("");
  }, [aberto, contrato]);

  if (!aberto || !contrato) return null;

  async function salvar(e) {

    e.preventDefault();

    setErro("");
    setSucesso("");

    const valor = Number(valorNovo);

    if (!Number.isFinite(valor) || valor <= 0) {
      setErro("Digite um valor válido.");
      return;
    }

    if (!senha) {
      setErro("Digite sua senha pra confirmar.");
      return;
    }

    setSalvando(true);

    try {

      await ContratoService.gerarAditivo(contrato.id, valor, senha);

      setSucesso("Pronto -- aditivo gerado e enviado pra assinatura na Clicksign.");

      onSalvo?.();

    } catch (err) {

      setErro(err?.message || "Não foi possível gerar o aditivo. Tenta de novo.");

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
            Gerar Aditivo de Valor
          </h3>
          <p className="mt-1 text-sm text-[var(--text-subtle)]">
            {contrato.inquilino?.nome || contrato.inquilinoNome || "Contrato"} -- valor atual: R$ {Number(contrato.valorAluguel || 0).toFixed(2)}
          </p>
        </div>

        <div>
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            Novo valor do aluguel (R$)
          </label>
          <input
            type="number"
            step="0.01"
            min="0"
            autoFocus
            value={valorNovo}
            onChange={(e) => setValorNovo(e.target.value)}
            className="border border-[var(--border-token)] bg-[var(--surface-2)] text-[var(--text)] rounded-xl p-3 w-full"
          />
        </div>

        <div>
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            Sua senha
          </label>
          <input
            type="password"
            autoComplete="new-password"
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
              {salvando ? "Enviando..." : "Gerar e Enviar"}
            </button>
          )}

        </div>

      </form>

    </div>
  );
}
