"use client";

import { useState } from "react";
import { Trash2, Eye, CheckCircle2 } from "lucide-react";

import Badge from "../ui/Badge";
import { usePermissao } from "../../../hooks/usePermissao";

const STATUS_CONFIG = {
  NOVO: { badge: "yellow", borda: "border-yellow-500/40", rotulo: "Novo" },
  LIDO: { badge: "blue", borda: "border-sky-500/40", rotulo: "Lido" },
  RESOLVIDO: { badge: "emerald", borda: "border-emerald-500/40", rotulo: "Resolvido" },
};

const CATEGORIA_ROTULO = {
  MANUTENCAO: "Manutenção",
  LIMPEZA: "Limpeza",
  BARULHO: "Barulho",
  SEGURANCA: "Segurança",
  ATENDIMENTO: "Atendimento",
  OUTROS: "Outros",
};

export default function FeedbackCard({
  feedbacks,
  onAtualizarStatus,
  onExcluir,
}) {

  const podeTriagem = usePermissao("feedbacks.triagem");
  const podeExcluir = usePermissao("feedbacks.excluir");

  const [excluindoId, setExcluindoId] = useState(null);
  const [senha, setSenha] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function confirmarExclusao() {

    if (!senha) {
      setErro("Digite sua senha pra confirmar.");
      return;
    }

    setEnviando(true);
    setErro("");

    try {

      await onExcluir(excluindoId, senha);

      setExcluindoId(null);
      setSenha("");

    } catch (err) {

      setErro(err.message || "Erro ao excluir feedback.");

    } finally {

      setEnviando(false);

    }

  }

  if (feedbacks.length === 0) {
    return (
      <div
        className="
          rounded-3xl
          border
          border-[var(--border-token)]
          bg-[var(--surface)]
          backdrop-blur-xl
          p-10
          text-center
        "
      >
        <p className="text-[var(--text-subtle)]">
          Nenhum feedback encontrado.
        </p>
      </div>
    );
  }

  return (

    <div className="space-y-4">

      {feedbacks.map((item) => {

        const config = STATUS_CONFIG[item.status] || STATUS_CONFIG.NOVO;

        return (

          <div
            key={item.id}
            className={`
              rounded-2xl
              border
              ${config.borda}
              bg-[var(--surface)]
              backdrop-blur-xl
              p-6
              transition-all
              duration-300
            `}
          >

            <div className="flex items-start justify-between gap-6 flex-wrap">

              <div className="flex-1 min-w-[280px] grid sm:grid-cols-2 xl:grid-cols-4 gap-5">

                <div>
                  <p className="text-xs text-[var(--text-faint)] uppercase tracking-wide">
                    Kitnet
                  </p>
                  <p className="text-[var(--text)] font-semibold mt-1">
                    {item.kitnet?.numero || item.kitnet?.nome || "-"}
                  </p>
                  <p className="text-[var(--text-faint)] text-xs mt-0.5">
                    {item.kitnet?.unidade?.nome || "-"}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-[var(--text-faint)] uppercase tracking-wide">
                    Categoria
                  </p>
                  <p className="text-[var(--text)] mt-1 text-sm">
                    {CATEGORIA_ROTULO[item.categoria] || item.categoria}
                  </p>
                  <p className="text-[var(--text-faint)] text-xs mt-0.5">
                    {new Date(item.createdAt).toLocaleString("pt-BR")}
                  </p>
                </div>

                <div className="xl:col-span-2">
                  <p className="text-xs text-[var(--text-faint)] uppercase tracking-wide">
                    Descrição
                  </p>
                  <p className="text-[var(--text-muted)] mt-1 text-sm line-clamp-2">
                    {item.descricao}
                  </p>
                  {(item.nomeInformado || item.contatoInformado) && (
                    <p className="text-[var(--text-faint)] text-xs mt-1">
                      {item.nomeInformado || "Anônimo"}
                      {item.contatoInformado && ` -- ${item.contatoInformado}`}
                    </p>
                  )}
                </div>

              </div>

              <div className="flex items-center gap-2 shrink-0">

                <Badge variant={config.badge}>
                  {config.rotulo}
                </Badge>

                {podeTriagem && item.status === "NOVO" && (
                  <button
                    onClick={() => onAtualizarStatus(item.id, "LIDO")}
                    title="Marcar como lido"
                    className="
                      w-10 h-10 rounded-xl
                      bg-[var(--surface-2)]
                      hover:bg-[var(--surface-3)]
                      flex items-center justify-center
                      transition
                    "
                  >
                    <Eye size={17} className="text-[var(--text-subtle)]" />
                  </button>
                )}

                {podeTriagem && item.status !== "RESOLVIDO" && (
                  <button
                    onClick={() => onAtualizarStatus(item.id, "RESOLVIDO")}
                    title="Marcar como resolvido"
                    className="
                      w-10 h-10 rounded-xl
                      bg-[var(--surface-2)]
                      hover:bg-emerald-500/10
                      flex items-center justify-center
                      transition
                    "
                  >
                    <CheckCircle2 size={17} className="text-emerald-400" />
                  </button>
                )}

                {podeExcluir && (
                  <button
                    onClick={() => {
                      setExcluindoId(item.id);
                      setSenha("");
                      setErro("");
                    }}
                    className="
                      w-10 h-10 rounded-xl
                      bg-[var(--surface-2)]
                      hover:bg-red-500/10
                      flex items-center justify-center
                      transition
                    "
                  >
                    <Trash2 size={17} className="text-red-400" />
                  </button>
                )}

              </div>

            </div>

          </div>

        );

      })}

      {excluindoId && (

        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">

          <div className="w-full max-w-md rounded-2xl border border-red-500/30 bg-[var(--surface)] p-7 space-y-5">

            <h3 className="text-xl font-bold text-red-400">
              Excluir feedback
            </h3>

            <p className="text-sm text-[var(--text-muted)]">
              Digite sua senha pra confirmar a exclusão. Essa ação não pode ser desfeita.
            </p>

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

            <div className="flex justify-end gap-3">

              <button
                type="button"
                onClick={() => setExcluindoId(null)}
                className="px-5 py-2.5 rounded-xl border border-[var(--border-token)] text-[var(--text-muted)]"
              >
                Cancelar
              </button>

              <button
                type="button"
                onClick={confirmarExclusao}
                disabled={enviando}
                className="px-5 py-2.5 rounded-xl bg-red-600 text-white font-semibold disabled:opacity-60"
              >
                {enviando ? "Excluindo..." : "Excluir"}
              </button>

            </div>

          </div>

        </div>

      )}

    </div>

  );

}
