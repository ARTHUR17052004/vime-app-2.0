"use client";

/* eslint-disable react-hooks/set-state-in-effect */

import { useEffect, useState } from "react";

import { KitnetService } from "@/services/kitnets.service";

// Reajuste em massa do aluguel (pedido do usuário em 10/12/2026, botão
// restrito ao Administrador -- ver "reajusteEmMassa" em
// administracao/permissoes/page.jsx). Aplica em todas as kitnets que
// batem com os filtros ativos da tela (mesma lista mostrada na tabela),
// nunca numa seleção escondida que o usuário não esteja vendo. Mesmo
// padrão de senha obrigatória dos outros modais sensíveis (ex.:
// ContratoAditivoModal).
export default function KitnetReajusteEmMassaModal({
  aberto,
  kitnets = [],
  onFechar,
  onSalvo,
}) {

  const [tipo, setTipo] = useState("percentual");
  const [valor, setValor] = useState("");
  const [senha, setSenha] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [sucesso, setSucesso] = useState("");

  useEffect(() => {
    if (!aberto) return;
    setTipo("percentual");
    setValor("");
    setSenha("");
    setErro("");
    setSucesso("");
  }, [aberto]);

  if (!aberto) return null;

  async function salvar(e) {

    e.preventDefault();

    setErro("");
    setSucesso("");

    const numero = Number(valor);

    if (!Number.isFinite(numero) || numero === 0) {
      setErro("Digite um valor válido.");
      return;
    }

    if (!senha) {
      setErro("Digite sua senha pra confirmar.");
      return;
    }

    setSalvando(true);

    try {

      const resultado = await KitnetService.reajustarEmMassa({
        kitnetIds: kitnets.map((k) => k.id),
        tipo,
        valor: numero,
        senhaConfirmacao: senha,
      });

      const atualizadas = resultado?.data?.atualizadas ?? resultado?.atualizadas ?? 0;

      setSucesso(`Pronto -- ${atualizadas} kitnet(s) reajustada(s).`);

      onSalvo?.();

    } catch (err) {

      setErro(err?.message || "Não foi possível aplicar o reajuste. Tenta de novo.");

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
            Reajuste em Massa
          </h3>
          <p className="mt-1 text-sm text-[var(--text-subtle)]">
            Aplica em {kitnets.length} kitnet(s) -- as mesmas que os filtros atuais estão mostrando.
          </p>
        </div>

        <div>
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            Tipo de reajuste
          </label>
          <select
            value={tipo}
            onChange={(e) => setTipo(e.target.value)}
            className="border border-[var(--border-token)] bg-[var(--surface-2)] text-[var(--text)] rounded-xl p-3 w-full"
          >
            <option value="percentual">Percentual (%) sobre o valor atual de cada kitnet</option>
            <option value="valor">Valor fixo (R$) igual pra todas</option>
          </select>
        </div>

        <div>
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            {tipo === "percentual" ? "Percentual (ex.: 10 para +10%, -5 para -5%)" : "Novo valor do aluguel (R$)"}
          </label>
          <input
            type="number"
            step="0.01"
            autoFocus
            value={valor}
            onChange={(e) => setValor(e.target.value)}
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
              disabled={salvando || kitnets.length === 0}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white font-semibold disabled:opacity-60"
            >
              {salvando ? "Aplicando..." : "Aplicar Reajuste"}
            </button>
          )}

        </div>

      </form>

    </div>
  );
}
