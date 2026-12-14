"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  LayoutGrid,
  TrendingUp,
  CalendarClock,
  AlertTriangle,
  Clock,
  Wallet,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  RefreshCw,
  Building2,
  FileText,
  ClipboardList,
  Info,
  TriangleAlert,
  Home,
  PieChart,
  FileWarning,
  FileCheck2,
  FileClock,
  Archive,
  ClipboardCheck,
  ClipboardX,
  CalendarCheck,
  ListChecks,
  ShieldAlert,
} from "lucide-react";

import MainLayout from "../components/layout/MainLayout";
import FadeIn from "../components/ui/FadeIn";
import Page from "../components/ui/Page";
import PageContainer from "../components/ui/PageContainer";
import SemPermissao from "../components/ui/SemPermissao";

import { InsightsService } from "@/services/insights.service";
import { usePermissao } from "../../hooks/usePermissao";
import { formatCurrency } from "@/utils/formatCurrency";
import KanbanBoard from "../components/kanban/KanbanBoard";

const ICONES = {
  recebido_periodo: TrendingUp,
  previsto_periodo: CalendarClock,
  cobrancas_vencidas: AlertTriangle,
  cobrancas_a_vencer: Clock,
  pagamentos_pendentes: Wallet,
  pendentes_periodo: Clock,
  vencidas_periodo: AlertTriangle,
  residencias_total: Building2,
  kitnets_total: Home,
  kitnets_ocupadas: Home,
  kitnets_vazias: Home,
  taxa_ocupacao: PieChart,
  imoveis_incompletos: FileWarning,
  contratos_vigentes: FileCheck2,
  contratos_vencendo: FileClock,
  contratos_pendentes: FileClock,
  contratos_encerrados: Archive,
  solicitacoes_abertas: ClipboardCheck,
  solicitacoes_atrasadas: ClipboardX,
  vistorias_agendadas: CalendarCheck,
  vistorias_pendentes: Clock,
  vistorias_atrasadas: ShieldAlert,
  ocorrencias_registradas: ListChecks,
};

function formatarDataCurta(iso) {
  if (!iso) return "";
  const [ano, mes, dia] = iso.split("-");
  return `${dia}/${mes}/${ano}`;
}

function formatarValor(indicador) {
  if (!indicador) return "";
  if (indicador.formato === "moeda") return formatCurrency(indicador.valor);
  if (indicador.formato === "percentual") return `${indicador.valor}%`;
  return String(indicador.valor);
}

function construirUrl(navegacao) {
  if (!navegacao) return "#";
  const params = new URLSearchParams(navegacao.query || {});
  const query = params.toString();
  return `${navegacao.href}${query ? `?${query}` : ""}`;
}

// Linha compacta de indicador: ícone pequeno + título + valor + uma
// linha de contexto. Clicar no corpo da linha leva pro módulo já
// filtrado; o botão "i" separado revela o critério de cálculo exato
// sem sair da tela (clique, não hover -- precisa funcionar no celular).
function LinhaIndicador({ indicador, expandido, onToggleInfo, onClick, carregando }) {

  const Icone = ICONES[indicador.chave] || TrendingUp;

  let contexto = `${indicador.quantidade} registro(s)`;

  if (indicador.comparacao && indicador.comparacao.variacaoPercentual !== null && indicador.comparacao.variacaoPercentual !== undefined) {
    const sinal = indicador.comparacao.variacaoPercentual >= 0 ? "+" : "";
    contexto += ` -- ${sinal}${indicador.comparacao.variacaoPercentual}% vs. período anterior`;
  } else if (indicador.escopo === "atual") {
    contexto += " -- agora, não muda com o período";
  }

  return (
    <div className={`border-t border-[var(--border-token)] transition-opacity ${carregando ? "opacity-50" : ""}`}>

      <div className="flex items-start gap-1 sm:gap-2">

        <button
          onClick={onClick}
          disabled={carregando}
          className="
            flex items-start gap-3
            pl-6 pr-2 py-4
            text-left
            hover:bg-[var(--surface-2)]
            transition
            flex-1 min-w-0
          "
        >

          <div
            className="
              w-9 h-9 shrink-0 mt-0.5
              rounded-xl
              bg-emerald-500/10 border border-emerald-500/20
              flex items-center justify-center
            "
          >
            <Icone size={15} className="text-emerald-400" />
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wide">
              {indicador.rotulo}
            </p>
            <p className="text-xl font-black text-[var(--text)] mt-0.5">
              {formatarValor(indicador)}
            </p>
            <p className="text-xs text-[var(--text-faint)] mt-0.5">
              {contexto}
            </p>
          </div>

          {/* Visível também no mobile -- sem isso não tinha nenhum sinal
              de que tocar na linha leva pra lista filtrada (ex.: "Kitnets
              vazias" -> /kitnets só com as vazias, "Cobranças vencidas" ->
              /financeiro só com as atrasadas). Pedido do usuário em
              01/12/2026. */}
          <ChevronRight size={16} className="text-[var(--text-faint)] mt-2 shrink-0" />

        </button>

        {indicador.criterio && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onToggleInfo(indicador.chave);
            }}
            title="Como esse número é calculado"
            className={`
              shrink-0 w-9 h-9 mt-2 mr-4
              rounded-full
              flex items-center justify-center
              transition
              ${expandido ? "bg-emerald-500/15 text-emerald-400" : "bg-[var(--surface-2)] text-[var(--text-faint)] hover:bg-[var(--surface-3)]"}
            `}
          >
            <Info size={15} />
          </button>
        )}

      </div>

      {expandido && indicador.criterio && (
        <div className="px-6 pb-4 -mt-2">
          <p className="text-xs text-[var(--text-muted)] bg-[var(--surface-2)] rounded-xl px-4 py-3 leading-relaxed">
            {indicador.criterio}
          </p>
        </div>
      )}

    </div>
  );
}

// Divisória entre os dois grupos (o que muda com o período x o que é
// sempre "agora") -- pedido explícito pra ficar bem visível, não só
// um texto pequeno junto do título do cartão.
function DivisoriaGrupo({ titulo, descricao }) {
  return (
    <div className="px-6 py-2.5 border-t border-[var(--border-token)] bg-[var(--surface-2)]">
      <p className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider">
        {titulo}
      </p>
      <p className="text-[11px] text-[var(--text-faint)] mt-0.5">
        {descricao}
      </p>
    </div>
  );
}

// Linha de módulo -- fechada por padrão, mostra só um resumo de uma
// linha; clicar expande e revela o conteúdo de verdade embaixo. Mesma
// linha serve pros módulos ainda não integrados (sem seta, nada pra
// abrir) e pro Financeiro (com seta, abre os indicadores). Pedido
// explícito: tudo começa resumido, o usuário escolhe o que quer abrir.
// Cada módulo é seu próprio cartão (borda + fundo fechando em volta),
// não mais uma linha dentro de um cartão único com as outras -- era
// só uma linha fina (border-t) separando onde um módulo/tabela acaba
// e o próximo começa, ficava tudo "colado" e difícil de saber até
// onde ia o conteúdo aberto de cada um. Agora o contorno do próprio
// cartão marca esse limite.
function LinhaModulo({ titulo, resumo, icone: Icone, expansivel = false, aberto = false, onToggle, children }) {
  return (
    <div
      className={`
        rounded-2xl border bg-[var(--surface)] overflow-hidden transition-colors
        ${aberto ? "border-emerald-500/30" : "border-[var(--border-token)]"}
      `}
    >

      <button
        onClick={expansivel ? onToggle : undefined}
        disabled={!expansivel}
        className={`
          w-full flex items-center gap-3
          px-6 py-4
          text-left
          ${expansivel ? "hover:bg-[var(--surface-2)] transition cursor-pointer" : "cursor-default"}
        `}
      >
        <Icone size={18} className={expansivel ? "text-emerald-400 shrink-0" : "text-[var(--text-faint)] shrink-0"} />
        <div className="min-w-0 flex-1">
          <p className={`font-semibold ${expansivel ? "text-[var(--text)]" : "text-[var(--text-muted)]"}`}>{titulo}</p>
          <p className="text-xs text-[var(--text-faint)] truncate">
            {resumo}
          </p>
        </div>
        {expansivel && (
          <ChevronDown
            size={16}
            className={`text-[var(--text-faint)] shrink-0 transition-transform ${aberto ? "rotate-180" : ""}`}
          />
        )}
      </button>

      {expansivel && aberto && children}

    </div>
  );
}

export default function VisaoGeralPage() {

  // Mesma permissão do Assistente VIME -- é a mesma tela de sempre,
  // só mudou de "aba dentro de Assistente" pra item próprio do menu
  // (pedido do usuário em 16/11/2026).
  const podeVisualizar = usePermissao("insights.visualizar");
  const podeVerQuadro = usePermissao("kanban.visualizar");

  // Pedido do usuário em 04/12/2026: BY virou o quadro Kanban (estilo
  // Trello) por padrão; os indicadores que já existiam aqui continuam
  // na aba "Indicadores", só deixaram de ser a tela de abertura.
  const [aba, setAba] = useState(podeVerQuadro ? "quadro" : "indicadores");

  const router = useRouter();

  const [resumo, setResumo] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");

  const [resumoImoveisDados, setResumoImoveisDados] = useState(null);
  const [erroImoveis, setErroImoveis] = useState("");

  const [resumoContratosDados, setResumoContratosDados] = useState(null);
  const [erroContratos, setErroContratos] = useState("");

  const [resumoSolicVistDados, setResumoSolicVistDados] = useState(null);
  const [erroSolicVist, setErroSolicVist] = useState("");

  // 0 = mês atual (o backend decide sozinho). Trocar de mês manda
  // inicio/fim explícitos -- sempre o 1º e o último dia do mês escolhido.
  const [mesOffset, setMesOffset] = useState(0);

  // Quais indicadores estão com o critério de cálculo aberto (clique no
  // botão "i" de cada linha) -- guarda por chave, não precisa resetar
  // ao trocar de período.
  const [expandidos, setExpandidos] = useState(() => new Set());

  const toggleInfo = (chave) => {
    setExpandidos((atual) => {
      const novo = new Set(atual);
      if (novo.has(chave)) novo.delete(chave);
      else novo.add(chave);
      return novo;
    });
  };

  // Começa fechado -- tudo na tela abre só quando o usuário pedir.
  const [financeiroAberto, setFinanceiroAberto] = useState(false);
  const [imoveisAberto, setImoveisAberto] = useState(false);
  const [contratosAberto, setContratosAberto] = useState(false);
  const [solicitacoesAberto, setSolicitacoesAberto] = useState(false);
  const [vistoriasAberto, setVistoriasAberto] = useState(false);

  // Período (seletor de mês + indicadores "Nesse período") começa
  // escondido dentro do Financeiro -- o essencial ao abrir o módulo é
  // "Situação agora" (o que está em aberto HOJE), não um recorte de
  // mês que o usuário só às vezes quer ver. Pedido do usuário em
  // 01/12/2026.
  const [periodoAberto, setPeriodoAberto] = useState(false);

  const carregar = useCallback(async () => {

    try {

      setCarregando(true);
      setErro("");

      let params = {};

      if (mesOffset !== 0) {
        const base = new Date();
        base.setDate(1);
        base.setMonth(base.getMonth() + mesOffset);
        const inicio = new Date(base.getFullYear(), base.getMonth(), 1);
        const fim = new Date(base.getFullYear(), base.getMonth() + 1, 0);
        const paraISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        params = { inicio: paraISO(inicio), fim: paraISO(fim) };
      }

      const [respostaFinanceiro, respostaImoveis, respostaContratos, respostaSolicVist] = await Promise.all([
        InsightsService.financeiro(params),
        InsightsService.imoveis().catch((err) => {
          // Cada módulo falha sozinho sem travar os outros -- guarda o
          // erro à parte e segue com o resto normalmente.
          setErroImoveis(err.message || "Não foi possível carregar Imóveis e Kitnets.");
          return null;
        }),
        InsightsService.contratos().catch((err) => {
          setErroContratos(err.message || "Não foi possível carregar Contratos.");
          return null;
        }),
        InsightsService.solicitacoesVistorias().catch((err) => {
          setErroSolicVist(err.message || "Não foi possível carregar Solicitações e Vistorias.");
          return null;
        }),
      ]);

      setResumo(respostaFinanceiro.data || respostaFinanceiro);

      if (respostaImoveis) {
        setErroImoveis("");
        setResumoImoveisDados(respostaImoveis.data || respostaImoveis);
      }

      if (respostaContratos) {
        setErroContratos("");
        setResumoContratosDados(respostaContratos.data || respostaContratos);
      }

      if (respostaSolicVist) {
        setErroSolicVist("");
        setResumoSolicVistDados(respostaSolicVist.data || respostaSolicVist);
      }

    } catch (err) {

      setErro(err.message || "Não foi possível carregar o BI (Soluções Rápidas).");

    } finally {

      setCarregando(false);

    }

  }, [mesOffset]);

  useEffect(() => {

    // eslint-disable-next-line react-hooks/set-state-in-effect
    carregar();

  }, [carregar]);

  if (!podeVisualizar) {
    return <SemPermissao />;
  }

  const indicadores = resumo?.indicadores || [];
  const indicadoresPeriodo = indicadores.filter((i) => i.escopo === "periodo");
  const indicadoresAtual = indicadores.filter((i) => i.escopo === "atual");

  const recebido = indicadores.find((i) => i.chave === "recebido_periodo");
  const vencidasPeriodo = indicadores.find((i) => i.chave === "vencidas_periodo");

  const resumoFinanceiro =
    carregando && indicadores.length === 0
      ? "Calculando..."
      : recebido && vencidasPeriodo
        ? `Recebido ${formatCurrency(recebido.valor)} no período -- ${formatCurrency(vencidasPeriodo.valor)} vencido no período`
        : "Toque para ver os indicadores.";

  const indicadoresImoveis = resumoImoveisDados?.indicadores || [];
  const taxaOcupacao = indicadoresImoveis.find((i) => i.chave === "taxa_ocupacao");
  const kitnetsVaziasInd = indicadoresImoveis.find((i) => i.chave === "kitnets_vazias");

  const resumoImoveisTexto = erroImoveis
    ? "Não foi possível carregar."
    : carregando && indicadoresImoveis.length === 0
      ? "Calculando..."
      : taxaOcupacao && kitnetsVaziasInd
        ? `${taxaOcupacao.valor}% ocupado agora -- ${kitnetsVaziasInd.valor} kitnet(s) vazia(s)`
        : "Toque para ver os indicadores.";

  const indicadoresContratos = resumoContratosDados?.indicadores || [];
  const contratosVigentesInd = indicadoresContratos.find((i) => i.chave === "contratos_vigentes");
  const contratosVencendoInd = indicadoresContratos.find((i) => i.chave === "contratos_vencendo");

  const resumoContratosTexto = erroContratos
    ? "Não foi possível carregar."
    : carregando && indicadoresContratos.length === 0
      ? "Calculando..."
      : contratosVigentesInd && contratosVencendoInd
        ? `${contratosVigentesInd.valor} vigente(s) -- ${contratosVencendoInd.valor} vencendo em breve`
        : "Toque para ver os indicadores.";

  // Mesma chamada de API de antes (um resumo só, solicitações + vistorias
  // juntas) -- só a exibição que separa em dois cards (pedido do usuário
  // em 14/12/2026: no mobile os dois assuntos vinham misturados num card
  // só, "Solicitações e Vistorias").
  const indicadoresSolicVist = resumoSolicVistDados?.indicadores || [];
  const indicadoresSolicitacoes = indicadoresSolicVist.filter((i) => i.chave.startsWith("solicitacoes_"));
  const indicadoresVistorias = indicadoresSolicVist.filter((i) => !i.chave.startsWith("solicitacoes_"));

  const solicitacoesAbertasInd = indicadoresSolicVist.find((i) => i.chave === "solicitacoes_abertas");
  const solicitacoesAtrasadasInd = indicadoresSolicVist.find((i) => i.chave === "solicitacoes_atrasadas");
  const vistoriasAtrasadasInd = indicadoresSolicVist.find((i) => i.chave === "vistorias_atrasadas");
  const vistoriasPendentesInd = indicadoresSolicVist.find((i) => i.chave === "vistorias_pendentes");

  const resumoSolicitacoesTexto = erroSolicVist
    ? "Não foi possível carregar."
    : carregando && indicadoresSolicVist.length === 0
      ? "Calculando..."
      : solicitacoesAbertasInd && solicitacoesAtrasadasInd
        ? `${solicitacoesAbertasInd.valor} aberta(s) -- ${solicitacoesAtrasadasInd.valor} atrasada(s)`
        : "Toque para ver os indicadores.";

  const resumoVistoriasTexto = erroSolicVist
    ? "Não foi possível carregar."
    : carregando && indicadoresSolicVist.length === 0
      ? "Calculando..."
      : vistoriasPendentesInd && vistoriasAtrasadasInd
        ? `${vistoriasPendentesInd.valor} pendente(s) -- ${vistoriasAtrasadasInd.valor} atrasada(s)`
        : "Toque para ver os indicadores.";

  return (

    <MainLayout>

      <Page>

        <PageContainer>

          <FadeIn>

            <div className="flex items-center justify-between gap-4 flex-wrap">

              <div className="flex items-center gap-3">

                <div
                  className="
                    w-12 h-12
                    rounded-2xl
                    bg-emerald-500/10
                    border border-emerald-500/20
                    flex items-center justify-center
                  "
                >
                  <LayoutGrid size={22} className="text-emerald-400" />
                </div>

                <div>
                  <h1 className="text-4xl font-black text-[var(--text)]">
                    BI (Soluções Rápidas)
                  </h1>
                  <p className="text-[var(--text-subtle)]">
                    Indicadores de toda a operação, organizados por módulo.
                  </p>
                </div>

              </div>

              <button
                onClick={carregar}
                disabled={carregando}
                title="Atualizar"
                className="
                  w-11 h-11 shrink-0
                  rounded-xl
                  bg-[var(--surface-2)] hover:bg-[var(--surface-3)]
                  flex items-center justify-center
                  transition
                  disabled:opacity-50
                "
              >
                <RefreshCw size={18} className={`text-[var(--text-muted)] ${carregando ? "animate-spin" : ""}`} />
              </button>

            </div>

          </FadeIn>

          {podeVerQuadro && (
            <FadeIn delay={0.08}>
              <div className="flex items-center gap-2 mt-6">
                <button
                  onClick={() => setAba("quadro")}
                  className={`px-4 py-2 rounded-xl text-sm font-semibold transition ${aba === "quadro" ? "bg-emerald-700/40 border border-emerald-500/30 text-white" : "text-[var(--text-faint)] hover:bg-[var(--surface-2)]"}`}
                >
                  Quadro
                </button>
                <button
                  onClick={() => setAba("indicadores")}
                  className={`px-4 py-2 rounded-xl text-sm font-semibold transition ${aba === "indicadores" ? "bg-emerald-700/40 border border-emerald-500/30 text-white" : "text-[var(--text-faint)] hover:bg-[var(--surface-2)]"}`}
                >
                  Indicadores
                </button>
              </div>
            </FadeIn>
          )}

          {aba === "quadro" && podeVerQuadro && (
            <FadeIn delay={0.14}>
              <div className="mt-6">
                <KanbanBoard />
              </div>
            </FadeIn>
          )}

          {aba === "indicadores" && (
          <>

          {erro && (
            <FadeIn delay={0.05}>
              <div
                className="
                  mt-6 flex items-center justify-between gap-4 flex-wrap
                  rounded-2xl border border-red-500/20 bg-red-500/10
                  px-5 py-4
                "
              >
                <div className="flex items-center gap-2.5 text-red-300">
                  <TriangleAlert size={18} className="shrink-0" />
                  {erro}
                </div>
                <button
                  onClick={carregar}
                  className="text-sm font-semibold text-red-200 hover:text-white underline shrink-0"
                >
                  Tentar novamente
                </button>
              </div>
            </FadeIn>
          )}

          <FadeIn delay={0.18}>
            <div className="mt-8">

              <h2 className="text-sm font-bold text-[var(--text-muted)] uppercase tracking-wide mb-3 px-1">
                Módulos
              </h2>

              <div className="space-y-3">

                <LinhaModulo
                  titulo="Financeiro"
                  resumo={resumoFinanceiro}
                  icone={TrendingUp}
                  expansivel
                  aberto={financeiroAberto}
                  onToggle={() => setFinanceiroAberto((v) => !v)}
                >

                  {/* "Situação agora" primeiro e sempre visível -- é o
                      essencial (o que está em aberto HOJE, não depende de
                      mês nenhum). O recorte por período vem depois,
                      escondido atrás da setinha. Pedido do usuário em
                      01/12/2026. */}
                  {indicadoresAtual.length > 0 && (
                    <>
                      <DivisoriaGrupo
                        titulo="Situação agora"
                        descricao="Não muda com o período -- é sempre o momento atual."
                      />
                      {indicadoresAtual.map((ind) => (
                        <LinhaIndicador
                          key={ind.chave}
                          indicador={ind}
                          expandido={expandidos.has(ind.chave)}
                          onToggleInfo={toggleInfo}
                          carregando={carregando}
                          onClick={() => router.push(construirUrl(ind.navegacao))}
                        />
                      ))}
                    </>
                  )}

                  <button
                    onClick={(e) => { e.stopPropagation(); setPeriodoAberto((v) => !v); }}
                    className="
                      w-full flex items-center justify-between gap-3
                      px-6 py-3 border-t border-[var(--border-token)]
                      text-left hover:bg-[var(--surface-2)] transition
                    "
                  >
                    <span className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wide">
                      Período {resumo?.periodo ? `· ${formatarDataCurta(resumo.periodo.inicio)} a ${formatarDataCurta(resumo.periodo.fim)}` : ""}
                    </span>
                    <ChevronDown
                      size={16}
                      className={`text-[var(--text-faint)] shrink-0 transition-transform ${periodoAberto ? "rotate-180" : ""}`}
                    />
                  </button>

                  {periodoAberto && (
                    <>

                      <div className="px-6 py-4 flex items-center justify-between gap-3 flex-wrap bg-[var(--surface-2)]">

                        <div>
                          <p className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wide">
                            Período
                          </p>
                          <p className="text-sm text-[var(--text)] mt-0.5">
                            {resumo?.periodo
                              ? `${formatarDataCurta(resumo.periodo.inicio)} a ${formatarDataCurta(resumo.periodo.fim)}`
                              : "Carregando..."}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">

                          <button
                            onClick={(e) => { e.stopPropagation(); setMesOffset((v) => v - 1); }}
                            className="w-9 h-9 rounded-xl bg-[var(--surface)] hover:bg-[var(--surface-3)] flex items-center justify-center transition"
                            title="Mês anterior"
                          >
                            <ChevronLeft size={16} className="text-[var(--text-muted)]" />
                          </button>

                          {mesOffset !== 0 && (
                            <button
                              onClick={(e) => { e.stopPropagation(); setMesOffset(0); }}
                              className="text-xs text-emerald-400 hover:underline px-1 whitespace-nowrap"
                            >
                              Mês atual
                            </button>
                          )}

                          <button
                            onClick={(e) => { e.stopPropagation(); setMesOffset((v) => v + 1); }}
                            className="w-9 h-9 rounded-xl bg-[var(--surface)] hover:bg-[var(--surface-3)] flex items-center justify-center transition"
                            title="Próximo mês"
                          >
                            <ChevronRight size={16} className="text-[var(--text-muted)]" />
                          </button>

                        </div>

                      </div>

                      {indicadoresPeriodo.length > 0 && (
                        <>
                          <DivisoriaGrupo
                            titulo="Nesse período"
                            descricao="Muda quando você troca o mês acima."
                          />
                          {indicadoresPeriodo.map((ind) => (
                            <LinhaIndicador
                              key={ind.chave}
                              indicador={ind}
                              expandido={expandidos.has(ind.chave)}
                              onToggleInfo={toggleInfo}
                              carregando={carregando}
                              onClick={() => router.push(construirUrl(ind.navegacao))}
                            />
                          ))}
                        </>
                      )}

                    </>
                  )}

                </LinhaModulo>

                <LinhaModulo
                  titulo="Imóveis e Kitnets"
                  resumo={resumoImoveisTexto}
                  icone={Building2}
                  expansivel
                  aberto={imoveisAberto}
                  onToggle={() => setImoveisAberto((v) => !v)}
                >

                  {erroImoveis && (
                    <div className="px-6 pb-4 pt-1">
                      <div className="flex items-center justify-between gap-3 flex-wrap rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3">
                        <span className="text-xs text-red-300">{erroImoveis}</span>
                        <button
                          onClick={carregar}
                          className="text-xs font-semibold text-red-200 hover:text-white underline shrink-0"
                        >
                          Tentar novamente
                        </button>
                      </div>
                    </div>
                  )}

                  {indicadoresImoveis.map((ind) => (
                    <LinhaIndicador
                      key={ind.chave}
                      indicador={ind}
                      expandido={expandidos.has(ind.chave)}
                      onToggleInfo={toggleInfo}
                      carregando={carregando}
                      onClick={() => router.push(construirUrl(ind.navegacao))}
                    />
                  ))}

                </LinhaModulo>

                <LinhaModulo
                  titulo="Contratos"
                  resumo={resumoContratosTexto}
                  icone={FileText}
                  expansivel
                  aberto={contratosAberto}
                  onToggle={() => setContratosAberto((v) => !v)}
                >

                  {erroContratos && (
                    <div className="px-6 pb-4 pt-1">
                      <div className="flex items-center justify-between gap-3 flex-wrap rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3">
                        <span className="text-xs text-red-300">{erroContratos}</span>
                        <button
                          onClick={carregar}
                          className="text-xs font-semibold text-red-200 hover:text-white underline shrink-0"
                        >
                          Tentar novamente
                        </button>
                      </div>
                    </div>
                  )}

                  {indicadoresContratos.map((ind) => (
                    <LinhaIndicador
                      key={ind.chave}
                      indicador={ind}
                      expandido={expandidos.has(ind.chave)}
                      onToggleInfo={toggleInfo}
                      carregando={carregando}
                      onClick={() => router.push(construirUrl(ind.navegacao))}
                    />
                  ))}

                </LinhaModulo>

                <LinhaModulo
                  titulo="Solicitações"
                  resumo={resumoSolicitacoesTexto}
                  icone={ClipboardList}
                  expansivel
                  aberto={solicitacoesAberto}
                  onToggle={() => setSolicitacoesAberto((v) => !v)}
                >

                  {erroSolicVist && (
                    <div className="px-6 pb-4 pt-1">
                      <div className="flex items-center justify-between gap-3 flex-wrap rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3">
                        <span className="text-xs text-red-300">{erroSolicVist}</span>
                        <button
                          onClick={carregar}
                          className="text-xs font-semibold text-red-200 hover:text-white underline shrink-0"
                        >
                          Tentar novamente
                        </button>
                      </div>
                    </div>
                  )}

                  {indicadoresSolicitacoes.map((ind) => (
                    <LinhaIndicador
                      key={ind.chave}
                      indicador={ind}
                      expandido={expandidos.has(ind.chave)}
                      onToggleInfo={toggleInfo}
                      carregando={carregando}
                      onClick={() => router.push(construirUrl(ind.navegacao))}
                    />
                  ))}

                </LinhaModulo>

                <LinhaModulo
                  titulo="Vistorias"
                  resumo={resumoVistoriasTexto}
                  icone={ClipboardCheck}
                  expansivel
                  aberto={vistoriasAberto}
                  onToggle={() => setVistoriasAberto((v) => !v)}
                >

                  {erroSolicVist && (
                    <div className="px-6 pb-4 pt-1">
                      <div className="flex items-center justify-between gap-3 flex-wrap rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3">
                        <span className="text-xs text-red-300">{erroSolicVist}</span>
                        <button
                          onClick={carregar}
                          className="text-xs font-semibold text-red-200 hover:text-white underline shrink-0"
                        >
                          Tentar novamente
                        </button>
                      </div>
                    </div>
                  )}

                  {indicadoresVistorias.map((ind) => (
                    <LinhaIndicador
                      key={ind.chave}
                      indicador={ind}
                      expandido={expandidos.has(ind.chave)}
                      onToggleInfo={toggleInfo}
                      carregando={carregando}
                      onClick={() => router.push(construirUrl(ind.navegacao))}
                    />
                  ))}

                </LinhaModulo>

              </div>

            </div>
          </FadeIn>

          {resumo?.geradoEm && (
            <FadeIn delay={0.26}>
              <p className="text-center text-xs text-[var(--text-muted)] mt-6">
                Última atualização: {new Date(resumo.geradoEm).toLocaleString("pt-BR")}
              </p>
            </FadeIn>
          )}

          </>
          )}

        </PageContainer>

      </Page>

    </MainLayout>

  );

}
