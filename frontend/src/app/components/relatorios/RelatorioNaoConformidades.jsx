/* eslint-disable react-hooks/set-state-in-effect */

"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronRight, Copy, Check, FileDown, FileSpreadsheet, RefreshCw } from "lucide-react";

import Card from "../ui/Card";
import Button from "../ui/Button";

import { RelatorioService } from "@/services/relatorio.service";
import { exportarPDF, exportarExcel } from "@/utils/exportar";

function totalOcorrencias(grupo) {
  return grupo.categorias.reduce((soma, c) => soma + c.quantidade, 0);
}

// Texto corrido pra colar direto no WhatsApp/e-mail (não tem envio
// automático pro painel ainda -- pedido do usuário em 29/12/2026: ele
// manda manualmente, o sistema só monta o conteúdo certinho).
function textoDoGrupo(grupo) {
  const linhas = [
    `*Não Conformidades — ${grupo.nomeLocador}*`,
    `${totalOcorrencias(grupo)} pendência(s) no total`,
    "",
  ];
  grupo.categorias.forEach((cat) => {
    linhas.push(`*${cat.titulo}* (${cat.quantidade})`);
    cat.itens.forEach((item) => {
      linhas.push(`• ${item.titulo} — ${item.detalhe}`);
    });
    linhas.push("");
  });
  return linhas.join("\n").trim();
}

export default function RelatorioNaoConformidades({ podeExportar = true }) {

  const [grupos, setGrupos] = useState([]);
  const [naoImplementados, setNaoImplementados] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [atualizando, setAtualizando] = useState(false);
  const [erro, setErro] = useState("");
  const [expandidos, setExpandidos] = useState({});
  const [copiadoId, setCopiadoId] = useState("");

  function alternar(chave) {
    setExpandidos((prev) => ({ ...prev, [chave]: !prev[chave] }));
  }

  async function carregar() {
    setErro("");
    try {
      const resposta = await RelatorioService.listarNaoConformidades();
      const dados = resposta.data || {};
      const lista = Object.values(dados.porLocador || {}).filter((g) => g.categorias.length > 0);
      lista.sort((a, b) => a.nomeLocador.localeCompare(b.nomeLocador, "pt-BR"));
      setGrupos(lista);
      setNaoImplementados(dados.naoImplementados || []);
    } catch (err) {
      setErro(err.message || "Erro ao carregar as não conformidades.");
    } finally {
      setCarregando(false);
      setAtualizando(false);
    }
  }

  useEffect(() => {
    carregar();
  }, []);

  async function recarregar() {
    setAtualizando(true);
    await carregar();
  }

  async function copiar(grupo) {
    try {
      await navigator.clipboard.writeText(textoDoGrupo(grupo));
      setCopiadoId(grupo.locadorId);
      setTimeout(() => setCopiadoId(""), 2000);
    } catch {
      // clipboard pode falhar (navegador antigo, http sem https) --
      // sem travar a tela, só não copia sozinho.
    }
  }

  function exportar(formato) {

    const secoes = grupos.map((g) => ({
      titulo: g.nomeLocador,
      nome: g.nomeLocador,
      colunas: ["Categoria", "Título", "Detalhe"],
      linhas: g.categorias.flatMap((cat) =>
        cat.itens.map((item) => [cat.titulo, item.titulo, item.detalhe])
      ),
    }));

    if (formato === "pdf") {
      exportarPDF({
        titulo: "Não Conformidades",
        subtitulo: `Gerado em ${new Date().toLocaleString("pt-BR")}`,
        secoes,
        nomeArquivo: "nao-conformidades",
      });
    } else {
      exportarExcel({
        abas: secoes,
        nomeArquivo: "nao-conformidades",
        infoLinhas: [`Gerado em ${new Date().toLocaleString("pt-BR")}`],
      });
    }

  }

  if (carregando) return null;

  return (

    <Card padding="lg">

      <div className="flex items-center justify-between gap-3 flex-wrap mb-2">

        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/20 p-2.5">
            <AlertTriangle size={18} className="text-amber-400" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-[var(--text)]">Não Conformidades</h3>
            <p className="text-sm text-[var(--text-subtle)]">Pendências operacionais que precisam de ação, calculadas ao vivo (sempre na hora).</p>
          </div>
        </div>

        <Button
          variant="secondary"
          size="sm"
          onClick={recarregar}
          disabled={atualizando}
          loading={atualizando}
          leftIcon={<RefreshCw size={14} />}
        >
          Atualizar
        </Button>

      </div>

      {erro && <p className="text-sm text-red-400 mt-4">{erro}</p>}

      {!erro && grupos.length === 0 && (
        <p className="text-sm text-emerald-400 py-6">Nenhuma pendência encontrada. Tudo em dia.</p>
      )}

      {grupos.map((grupo) => (

        <div key={grupo.locadorId} className="mt-6">

          <div className="flex items-center justify-between gap-3 flex-wrap mb-3">

            <h4 className="text-base font-bold text-[var(--text)]">
              {grupo.nomeLocador}
              <span className="ml-2 text-sm font-medium text-amber-400">{totalOcorrencias(grupo)} pendência(s)</span>
            </h4>

            <button
              onClick={() => copiar(grupo)}
              className="text-xs font-medium text-[var(--text-subtle)] hover:text-[var(--text)] inline-flex items-center gap-1.5 transition"
            >
              {copiadoId === grupo.locadorId ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
              {copiadoId === grupo.locadorId ? "Copiado!" : "Copiar texto pra enviar"}
            </button>

          </div>

          <div className="space-y-2">
            {grupo.categorias.map((cat) => {

              const chave = `${grupo.locadorId}-${cat.id}`;
              const aberto = !!expandidos[chave];

              return (

                <div key={cat.id} className="rounded-xl border border-[var(--border-token)] overflow-hidden">

                  <button
                    onClick={() => alternar(chave)}
                    className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[var(--surface-3)] transition"
                  >
                    <span className="flex items-center gap-2 text-sm font-medium text-[var(--text)]">
                      {aberto ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      {cat.titulo}
                    </span>
                    <span className="text-xs font-semibold text-amber-400 bg-amber-500/10 rounded-full px-2.5 py-0.5">{cat.quantidade}</span>
                  </button>

                  {aberto && (
                    <ul className="px-4 pb-3 pt-2 space-y-1.5 border-t border-[var(--border-token)]">
                      {cat.itens.map((item, i) => (
                        <li key={i} className="text-sm text-[var(--text-subtle)]">
                          <span className="text-[var(--text)] font-medium">{item.titulo}</span> — {item.detalhe}
                        </li>
                      ))}
                    </ul>
                  )}

                </div>

              );

            })}
          </div>

        </div>

      ))}

      {naoImplementados.length > 0 && (
        <div className="text-xs text-[var(--text-faint)] mt-6 pt-4 border-t border-[var(--border-token)] space-y-1">
          <p className="font-medium text-[var(--text-faint)]">Ainda não verificados automaticamente:</p>
          {naoImplementados.map((texto, i) => (
            <p key={i}>• {texto}</p>
          ))}
        </div>
      )}

      {podeExportar && grupos.length > 0 && (
        <div className="flex items-center gap-3 mt-6 pt-4 border-t border-[var(--border-token)]">
          <Button variant="secondary" size="sm" onClick={() => exportar("pdf")} leftIcon={<FileDown size={14} />}>
            PDF
          </Button>
          <Button variant="secondary" size="sm" onClick={() => exportar("excel")} leftIcon={<FileSpreadsheet size={14} />}>
            Excel
          </Button>
        </div>
      )}

    </Card>

  );

}
