"use client";

import { Fragment, useState } from "react";
import { BarChart3, FileDown, FileSpreadsheet, ChevronDown, ChevronRight } from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  LabelList,
} from "recharts";

import Card from "../ui/Card";
import Select from "../ui/Select";
import Input from "../ui/Input";
import Button from "../ui/Button";

import { ReceitaService, DespesaService } from "@/services/financeiro.service";
import { LocadorService } from "@/services/locadores.service";
import { PRESETS_PERIODO, intervaloDoPreset, dentroDoPeriodo } from "@/utils/periodos";
import { formatCurrency } from "@/utils/formatCurrency";
import { formatDate } from "@/utils/formatDate";
import { exportarPDF, exportarExcel } from "@/utils/exportar";
import { useIsMobile } from "@/hooks/useIsMobile";

function paraLista(resposta) {
  return Array.isArray(resposta) ? resposta : resposta?.data || [];
}

const paraInputDate = (data) => (data ? new Date(data).toISOString().slice(0, 10) : "");

function rotuloDoPeriodo(preset, inicio, fim) {
  if (preset !== "PERSONALIZADO") {
    return PRESETS_PERIODO.find((p) => p.chave === preset)?.rotulo || preset;
  }
  return inicio && fim ? `${formatDate(inicio)} a ${formatDate(fim)}` : "Personalizado";
}

const unidadeDaReceita = (r) => r.contrato?.unidade || r.inquilino?.kitnet?.unidade || null;

function formatarPercentual(valor) {
  return `${Math.round(valor)}%`;
}

export default function RelatorioFechamentoVime({ podeExportar = true }) {

  const isMobile = useIsMobile();

  const [preset, setPreset] = useState("MES_PASSADO");
  const [inicioPersonalizado, setInicioPersonalizado] = useState(null);
  const [fimPersonalizado, setFimPersonalizado] = useState(null);

  const [grupos, setGrupos] = useState(null);
  const [rotuloPeriodo, setRotuloPeriodo] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [expandidos, setExpandidos] = useState({});

  const alternarExpandido = (chave) => setExpandidos((prev) => ({ ...prev, [chave]: !prev[chave] }));

  // Monta as linhas (Entrada/Saída/Resultado) de um grupo de Vimes já
  // separado por locador. percSaidaEntrada é por linha (saída/entrada
  // da própria conta); a última coluna "%" é a fatia de ENTRADA de
  // cada conta sobre o total de entrada DESSE locador -- confirmado
  // com o usuário em 28/12/2026 (não é fatia do resultado).
  function montarLinhas(porVime) {

    const totalEntrada = [...porVime.values()].reduce((t, l) => t + l.entrada, 0);
    const totalSaida = [...porVime.values()].reduce((t, l) => t + l.saida, 0);
    const totalResultado = totalEntrada - totalSaida;

    const porData = (a, b) => new Date(b.data) - new Date(a.data);

    const linhas = [...porVime.values()]
      .sort((a, b) => a.conta.localeCompare(b.conta, "pt-BR"))
      .map((l) => ({
        ...l,
        resultado: l.entrada - l.saida,
        percSaidaEntrada: l.entrada > 0 ? (l.saida / l.entrada) * 100 : 0,
        percDoTotal: totalEntrada !== 0 ? (l.entrada / totalEntrada) * 100 : 0,
        detalheEntradas: [...l.detalheEntradas].sort(porData),
        detalheSaidas: [...l.detalheSaidas].sort(porData),
      }));

    const totais = {
      conta: "TOTAL",
      entrada: totalEntrada,
      saida: totalSaida,
      resultado: totalResultado,
      percSaidaEntrada: totalEntrada > 0 ? (totalSaida / totalEntrada) * 100 : 0,
      percDoTotal: 100,
    };

    return { linhas, totais };

  }

  // "Fechamento" é fluxo de caixa de verdade -- só o que realmente
  // entrou/saiu (dataPagamento), não o que só está lançado/previsto.
  // Separado por locador (SH/ARA, cada um com seu próprio total) --
  // pedido do usuário em 28/12/2026, no molde do antigo "RELATÓRIO
  // FECHAMENTO VIME" feito manualmente no Excel.
  async function gerar() {

    const periodo = preset === "PERSONALIZADO"
      ? { inicio: inicioPersonalizado, fim: fimPersonalizado }
      : intervaloDoPreset(preset);

    if (!periodo?.inicio || !periodo?.fim) {
      setErro("Escolha as duas datas do período personalizado antes de gerar.");
      return;
    }

    setCarregando(true);
    setErro("");

    try {

      const [receitas, despesas, locadores] = await Promise.all([
        ReceitaService.listar().then(paraLista).catch(() => []),
        DespesaService.listar().then(paraLista).catch(() => []),
        LocadorService.listar().then(paraLista).catch(() => []),
      ]);

      const nomePorLocadorId = new Map(locadores.map((l) => [l.id, l.nome?.trim()]));

      const receitasPagas = receitas.filter(
        (r) => (r.status === "PAGA" || r.status === "PAGO") && dentroDoPeriodo(r.dataPagamento, periodo.inicio, periodo.fim)
      );
      const despesasPagas = despesas.filter(
        (d) => (d.status === "PAGA" || d.status === "PAGO") && dentroDoPeriodo(d.dataPagamento, periodo.inicio, periodo.fim)
      );

      // locadorId -> Map(nomeVime -> {conta, entrada, saida, detalheEntradas, detalheSaidas})
      const porLocador = new Map();
      const linhaDe = (locadorId, nome) => {
        if (!porLocador.has(locadorId)) porLocador.set(locadorId, new Map());
        const porVime = porLocador.get(locadorId);
        if (!porVime.has(nome)) porVime.set(nome, { conta: nome, entrada: 0, saida: 0, detalheEntradas: [], detalheSaidas: [] });
        return porVime.get(nome);
      };

      receitasPagas.forEach((r) => {
        const unidade = unidadeDaReceita(r);
        const linha = linhaDe(unidade?.locadorId || "SEM_LOCADOR", unidade?.nome || "Sem residência");
        linha.entrada += Number(r.valor || 0);
        linha.detalheEntradas.push({
          descricao: r.contrato?.inquilino?.nome || r.inquilino?.nome || r.pagadorNome || r.descricao || "(sem descrição)",
          categoria: r.categoria,
          valor: Number(r.valor || 0),
          data: r.dataPagamento,
        });
      });

      despesasPagas.forEach((d) => {
        const linha = linhaDe(d.unidade?.locadorId || "SEM_LOCADOR", d.unidade?.nome || "Sem residência");
        linha.saida += Number(d.valor || 0);
        linha.detalheSaidas.push({
          descricao: d.descricao || "(sem descrição)",
          categoria: d.categoria,
          valor: Number(d.valor || 0),
          data: d.dataPagamento,
        });
      });

      const gruposMontados = [...porLocador.entries()]
        .map(([locadorId, porVime]) => ({
          locadorId,
          nomeLocador: nomePorLocadorId.get(locadorId) || "Sem locador vinculado",
          ...montarLinhas(porVime),
        }))
        .sort((a, b) => a.nomeLocador.localeCompare(b.nomeLocador, "pt-BR"));

      setGrupos(gruposMontados);
      setRotuloPeriodo(rotuloDoPeriodo(preset, periodo.inicio, periodo.fim));

    } catch (err) {

      setErro(err.message || "Erro ao gerar o fechamento.");

    } finally {

      setCarregando(false);

    }

  }

  function exportar(formato) {

    if (!grupos) return;

    const colunas = ["Conta", "Entrada", "Saída", "% Saída/Entrada", "Resultado", "%"];
    const linhaParaExport = (l) => [
      l.conta,
      formatCurrency(l.entrada),
      formatCurrency(l.saida),
      formatarPercentual(l.percSaidaEntrada),
      formatCurrency(l.resultado),
      formatarPercentual(l.percDoTotal),
    ];

    const titulo = `Fechamento por Residência -- ${rotuloPeriodo}`;

    if (formato === "pdf") {
      exportarPDF({
        titulo,
        secoes: grupos.map((g) => ({
          titulo: g.nomeLocador,
          colunas,
          linhas: [...g.linhas.map(linhaParaExport), linhaParaExport(g.totais)],
        })),
        nomeArquivo: "fechamento-vime",
      });
    } else {
      exportarExcel({
        abas: grupos.map((g) => ({
          nome: g.nomeLocador,
          colunas,
          linhas: [...g.linhas.map(linhaParaExport), linhaParaExport(g.totais)],
        })),
        nomeArquivo: "fechamento-vime",
      });
    }

  }

  return (

    <Card padding="md">

      <div className="flex items-center gap-3 mb-6">
        <BarChart3 size={20} className="text-emerald-400" />
        <div>
          <h2 className="text-xl font-bold text-[var(--text)]">Fechamento por Residência</h2>
          <p className="text-sm text-[var(--text-subtle)]">Entrada x saída de cada Residência num período, só o que foi pago de verdade.</p>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-4 mb-6">

        <div className="flex-1 min-w-[220px]">
          <Select
            label="Período"
            value={preset}
            onChange={(e) => setPreset(e.target.value)}
          >
            {PRESETS_PERIODO.map((p) => (
              <option key={p.chave} value={p.chave}>{p.rotulo}</option>
            ))}
          </Select>
        </div>

        {preset === "PERSONALIZADO" && (
          <div className="grid grid-cols-2 gap-2 flex-1 min-w-[220px]">
            <Input type="date" size="sm" value={paraInputDate(inicioPersonalizado)} onChange={(e) => setInicioPersonalizado(e.target.value ? new Date(e.target.value) : null)} />
            <Input type="date" size="sm" value={paraInputDate(fimPersonalizado)} onChange={(e) => setFimPersonalizado(e.target.value ? new Date(e.target.value) : null)} />
          </div>
        )}

        <Button onClick={gerar} disabled={carregando}>
          {carregando ? "Gerando..." : "Gerar"}
        </Button>

      </div>

      {erro && (
        <div className="mb-6 rounded-xl border border-red-500/30 bg-red-500/10 px-5 py-3 text-sm text-red-400">
          {erro}
        </div>
      )}

      {grupos && (

        <div>

          {grupos.length === 0 ? (

            <p className="text-sm text-[var(--text-faint)] py-6 text-center">Nenhuma receita ou despesa paga nesse período.</p>

          ) : (

            <>

              {grupos.map((g) => (

                <div key={g.locadorId} className="mb-10 last:mb-0">

                  <h3 className="text-base font-bold text-[var(--text)] mb-4">{g.nomeLocador}</h3>

                  <div className="w-full h-[240px] sm:h-[280px] mb-6">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={g.linhas}
                        margin={{ top: 25, right: isMobile ? 4 : 20, left: isMobile ? -12 : 10, bottom: 15 }}
                      >
                        <CartesianGrid stroke="rgba(255,255,255,.05)" vertical={false} strokeDasharray="3 6" />
                        <XAxis
                          dataKey="conta"
                          tickLine={false}
                          axisLine={false}
                          interval={0}
                          tick={{ fill: "#94a3b8", fontSize: isMobile ? 10 : 13 }}
                        />
                        <YAxis hide />
                        <Tooltip
                          cursor={{ fill: "rgba(34,197,94,.08)" }}
                          formatter={(value) => formatCurrency(value)}
                          contentStyle={{ background: "#111827", border: "1px solid rgba(255,255,255,.08)", borderRadius: 16, color: "#fff" }}
                        />
                        <Bar dataKey="resultado" fill="#16a34a" radius={[6, 6, 0, 0]}>
                          <LabelList dataKey="resultado" position="top" formatter={(v) => formatCurrency(v)} fill="#94a3b8" fontSize={isMobile ? 10 : 12} />
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="overflow-x-auto rounded-2xl border border-[var(--border-token)]">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-[var(--border-token)] bg-[var(--surface-2)]">
                          <th className="text-left px-4 py-3 text-[var(--text-subtle)] font-semibold">Conta</th>
                          <th className="text-right px-4 py-3 text-[var(--text-subtle)] font-semibold">Entrada</th>
                          <th className="text-right px-4 py-3 text-[var(--text-subtle)] font-semibold">Saída</th>
                          <th className="text-right px-4 py-3 text-[var(--text-subtle)] font-semibold">% Saída/Entrada</th>
                          <th className="text-right px-4 py-3 text-[var(--text-subtle)] font-semibold">Resultado</th>
                          <th className="text-right px-4 py-3 text-[var(--text-subtle)] font-semibold">%</th>
                        </tr>
                      </thead>
                      <tbody>
                        {g.linhas.map((l) => {
                          const chave = `${g.locadorId}-${l.conta}`;
                          const aberto = !!expandidos[chave];
                          const temDetalhe = l.detalheEntradas.length > 0 || l.detalheSaidas.length > 0;
                          return (
                            <Fragment key={l.conta}>
                              <tr
                                onClick={() => temDetalhe && alternarExpandido(chave)}
                                className={`border-b border-[var(--border-token)] last:border-b-0 ${temDetalhe ? "cursor-pointer hover:bg-[var(--surface-2)]" : ""}`}
                              >
                                <td className="px-4 py-3 text-[var(--text)] font-medium">
                                  <span className="flex items-center gap-1.5">
                                    {temDetalhe ? (
                                      aberto ? <ChevronDown size={14} className="text-[var(--text-faint)]" /> : <ChevronRight size={14} className="text-[var(--text-faint)]" />
                                    ) : (
                                      <span className="inline-block w-[14px]" />
                                    )}
                                    {l.conta}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-right text-[var(--text)] tabular-nums">{formatCurrency(l.entrada)}</td>
                                <td className="px-4 py-3 text-right text-red-400 tabular-nums">{formatCurrency(l.saida)}</td>
                                <td className="px-4 py-3 text-right text-[var(--text-subtle)] tabular-nums">{formatarPercentual(l.percSaidaEntrada)}</td>
                                <td className="px-4 py-3 text-right text-emerald-400 font-semibold tabular-nums">{formatCurrency(l.resultado)}</td>
                                <td className="px-4 py-3 text-right text-[var(--text-subtle)] tabular-nums">{formatarPercentual(l.percDoTotal)}</td>
                              </tr>
                              {aberto && (
                                <tr className="border-b border-[var(--border-token)] last:border-b-0 bg-[var(--surface-2)]/40">
                                  <td colSpan={6} className="px-4 py-4">
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

                                      <div>
                                        <h4 className="text-xs font-semibold text-[var(--text-subtle)] uppercase mb-2">Entradas ({l.detalheEntradas.length})</h4>
                                        {l.detalheEntradas.length === 0 ? (
                                          <p className="text-xs text-[var(--text-faint)]">Nenhuma.</p>
                                        ) : (
                                          <div className="space-y-1.5">
                                            {l.detalheEntradas.map((e, i) => (
                                              <div key={i} className="flex items-center justify-between text-xs gap-2">
                                                <span className="text-[var(--text)] truncate">
                                                  {e.descricao}
                                                  <span className="text-[var(--text-faint)]"> — {e.categoria} — {formatDate(e.data)}</span>
                                                </span>
                                                <span className="text-[var(--text)] tabular-nums whitespace-nowrap">{formatCurrency(e.valor)}</span>
                                              </div>
                                            ))}
                                          </div>
                                        )}
                                      </div>

                                      <div>
                                        <h4 className="text-xs font-semibold text-[var(--text-subtle)] uppercase mb-2">Saídas ({l.detalheSaidas.length})</h4>
                                        {l.detalheSaidas.length === 0 ? (
                                          <p className="text-xs text-[var(--text-faint)]">Nenhuma.</p>
                                        ) : (
                                          <div className="space-y-1.5">
                                            {l.detalheSaidas.map((s, i) => (
                                              <div key={i} className="flex items-center justify-between text-xs gap-2">
                                                <span className="text-[var(--text)] truncate">
                                                  {s.descricao}
                                                  <span className="text-[var(--text-faint)]"> — {s.categoria} — {formatDate(s.data)}</span>
                                                </span>
                                                <span className="text-red-400 tabular-nums whitespace-nowrap">{formatCurrency(s.valor)}</span>
                                              </div>
                                            ))}
                                          </div>
                                        )}
                                      </div>

                                    </div>
                                  </td>
                                </tr>
                              )}
                            </Fragment>
                          );
                        })}
                        <tr className="bg-[var(--surface-2)] font-bold">
                          <td className="px-4 py-3 text-[var(--text)]">{g.totais.conta}</td>
                          <td className="px-4 py-3 text-right text-[var(--text)] tabular-nums">{formatCurrency(g.totais.entrada)}</td>
                          <td className="px-4 py-3 text-right text-red-400 tabular-nums">{formatCurrency(g.totais.saida)}</td>
                          <td className="px-4 py-3 text-right text-[var(--text-subtle)] tabular-nums">{formatarPercentual(g.totais.percSaidaEntrada)}</td>
                          <td className="px-4 py-3 text-right text-emerald-400 tabular-nums">{formatCurrency(g.totais.resultado)}</td>
                          <td className="px-4 py-3 text-right text-[var(--text-subtle)] tabular-nums">{formatarPercentual(g.totais.percDoTotal)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                </div>

              ))}

              {podeExportar && (
                <div className="grid grid-cols-2 gap-3 mt-4 max-w-sm ml-auto">
                  <button
                    onClick={() => exportar("pdf")}
                    className="flex items-center justify-center gap-2 bg-green-700 hover:bg-green-800 text-[var(--text)] py-3 rounded-2xl transition text-sm font-medium"
                  >
                    <FileDown size={15} /> PDF
                  </button>
                  <button
                    onClick={() => exportar("excel")}
                    className="flex items-center justify-center gap-2 bg-[var(--surface-2)] hover:bg-[var(--surface-3)] border border-[var(--border-token)] text-[var(--text)] py-3 rounded-2xl transition text-sm font-medium"
                  >
                    <FileSpreadsheet size={15} /> Excel
                  </button>
                </div>
              )}

            </>

          )}

        </div>

      )}

    </Card>

  );

}
