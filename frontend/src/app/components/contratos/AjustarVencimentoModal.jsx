"use client";

/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useState } from "react";

import { ContratoService } from "@/services/contratos.service";

// Caminho dedicado e mínimo só pro Dia de Vencimento -- criado em
// 30/11/2026 porque editar pela tela normal ("Editar Contrato") estava
// falhando sem nenhum erro visível pro usuário (nem auditoria, nem
// alerta). Aqui o try/catch sempre mostra sucesso ou erro explícito na
// tela, nunca fecha/recarrega em silêncio.
export default function AjustarVencimentoModal({
  aberto,
  contrato,
  onFechar,
  onSalvo,
}) {

  const [novoDia, setNovoDia] = useState("");
  const [senha, setSenha] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [sucesso, setSucesso] = useState("");

  useEffect(() => {
    if (!aberto || !contrato) return;
    setNovoDia(String(contrato.diaVencimento || ""));
    setSenha("");
    setErro("");
    setSucesso("");
  }, [aberto, contrato]);

  if (!aberto || !contrato) return null;

  async function salvar(e) {

    e.preventDefault();

    setErro("");
    setSucesso("");

    const dia = Number(novoDia);

    if (!Number.isInteger(dia) || dia < 1 || dia > 31) {
      setErro("Digite um dia válido, entre 1 e 31.");
      return;
    }

    if (!senha) {
      setErro("Digite sua senha pra confirmar.");
      return;
    }

    setSalvando(true);

    try {

      const resposta = await ContratoService.ajustarVencimento(contrato.id, dia, senha);

      const atualizado = resposta?.data || resposta;

      const receitasAtualizadas = atualizado?.receitasAtualizadas || 0;

      setSucesso(
        `Pronto -- dia de vencimento atualizado pra ${atualizado?.diaVencimento ?? dia}` +
        (receitasAtualizadas > 0
          ? `. ${receitasAtualizadas} cobrança(s) em aberto também foram ajustadas pra esse dia.`
          : ".")
      );

      onSalvo?.(atualizado);

    } catch (err) {

      // Nunca silencioso -- erro de rede, de senha, de validação, o que
      // for, sempre aparece explicado aqui.
      setErro(err?.message || "Não foi possível ajustar o vencimento. Tenta de novo.");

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
            Ajustar Dia de Vencimento
          </h3>
          <p className="mt-1 text-sm text-[var(--text-subtle)]">
            {contrato.inquilino?.nome || contrato.inquilinoNome || "Contrato"} -- dia atual: {contrato.diaVencimento}
          </p>
        </div>

        <div>
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            Novo dia (1 a 31)
          </label>
          <input
            type="number"
            min={1}
            max={31}
            autoFocus
            value={novoDia}
            onChange={(e) => setNovoDia(e.target.value)}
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
              {salvando ? "Salvando..." : "Salvar"}
            </button>
          )}

        </div>

      </form>

    </div>
  );
}
