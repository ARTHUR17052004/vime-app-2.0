"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  Zap,
  Power,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Activity,
  Gauge,
  Thermometer,
  WifiOff,
} from "lucide-react";

import MainLayout from "../components/layout/MainLayout";
import Page from "../components/ui/Page";
import PageContainer from "../components/ui/PageContainer";
import PageHeader from "../components/ui/PageHeader";
import Button from "../components/ui/Button";
import SemPermissao from "../components/ui/SemPermissao";
import SearchInput from "../components/common/SearchInput";
import ResidenciaFiltro from "../components/common/ResidenciaFiltro";

import DesligarDisjuntorModal from "../components/disjuntores/DesligarDisjuntorModal";
import DisjuntoresPendentes from "../components/disjuntores/DisjuntoresPendentes";

import { EnergiaService } from "../../services/energia.service";
import { DisjuntorService } from "../../services/disjuntores.service";
import { usePermissao } from "../../hooks/usePermissao";

const CORES_STATUS = {
  verde: { barra: "bg-emerald-500", texto: "text-emerald-400", badge: "bg-emerald-500/10 border-emerald-500/30 text-emerald-400" },
  amarelo: { barra: "bg-amber-400", texto: "text-amber-400", badge: "bg-amber-500/10 border-amber-500/30 text-amber-400" },
  vermelho: { barra: "bg-red-500 animate-pulse", texto: "text-red-400", badge: "bg-red-500/10 border-red-500/30 text-red-400" },
};

export default function RedeDeEnergiaPage() {

  const router = useRouter();

  const podeVisualizar = usePermissao("disjuntores.visualizar");
  const podeControlar = usePermissao("disjuntores.controlar");
  const podeGerenciar = usePermissao("disjuntores.gerenciar");

  const [kitnets, setKitnets] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [expandidas, setExpandidas] = useState(new Set());
  const [acionando, setAcionando] = useState(null);
  const [kitnetParaDesligar, setKitnetParaDesligar] = useState(null);

  // Filtros -- pedido do usuário em 03/12/2026, pra achar uma kitnet
  // específica rápido em vez de rolar as 117. Sem filtro de período:
  // essa tela mostra o status AO VIVO de cada uma, não uma lista
  // histórica com data pra filtrar, como Financeiro/Contratos.
  const [search, setSearch] = useState("");
  const [residenciaSelecionada, setResidenciaSelecionada] = useState("");
  const [statusFiltro, setStatusFiltro] = useState("");

  const carregar = useCallback(async () => {

    try {

      setErro("");
      const resposta = await EnergiaService.listarRede();
      setKitnets(resposta.data || []);

    } catch (err) {

      setErro(err.message || "Erro ao carregar a rede de energia.");

    } finally {

      setCarregando(false);

    }

  }, []);

  useEffect(() => {

    // eslint-disable-next-line react-hooks/set-state-in-effect
    carregar();

  }, [carregar]);

  const alternarExpandida = (id) => {
    setExpandidas((prev) => {
      const nova = new Set(prev);
      if (nova.has(id)) nova.delete(id);
      else nova.add(id);
      return nova;
    });
  };

  const atualizarKitnetLocal = (id, mudancas) => {
    setKitnets((prev) => prev.map((k) => (k.id === id ? { ...k, ...mudancas } : k)));
  };

  const ligar = async (kitnet) => {

    setAcionando(kitnet.id);

    try {

      await DisjuntorService.ligar(kitnet.disjuntorDeviceId);
      atualizarKitnetLocal(kitnet.id, { ligado: true });
      setTimeout(carregar, 2500);

    } catch (err) {

      setErro(err.message || "Erro ao ligar.");

    } finally {

      setAcionando(null);

    }

  };

  const desligar = async (senhaConfirmacao) => {

    const kitnet = kitnetParaDesligar;
    setAcionando(kitnet.id);

    try {

      await DisjuntorService.desligar(kitnet.disjuntorDeviceId, senhaConfirmacao);
      atualizarKitnetLocal(kitnet.id, { ligado: false });
      setTimeout(carregar, 2500);

    } finally {

      setAcionando(null);

    }

  };

  if (!podeVisualizar) {
    return <SemPermissao />;
  }

  const resumo = kitnets.reduce(
    (acc, k) => {
      if (!k.disjuntorDeviceId) acc.semDisjuntor++;
      else if (k.status === "vermelho") acc.vermelho++;
      else if (k.status === "amarelo") acc.amarelo++;
      else acc.verde++;
      return acc;
    },
    { verde: 0, amarelo: 0, vermelho: 0, semDisjuntor: 0 }
  );

  const kitnetsFiltradas = kitnets.filter((k) => {

    if (residenciaSelecionada && k.unidadeId !== residenciaSelecionada) return false;

    if (statusFiltro === "SEM_DISJUNTOR" && k.disjuntorDeviceId) return false;
    if (statusFiltro && statusFiltro !== "SEM_DISJUNTOR" && k.status !== statusFiltro.toLowerCase()) return false;

    if (search) {
      const termo = search.toLowerCase();
      const texto = `${k.nome || ""} ${k.numero || ""} ${k.unidadeNome || ""}`.toLowerCase();
      if (!texto.includes(termo)) return false;
    }

    return true;

  });

  return (

    <MainLayout>

      <Page>

        <PageContainer>

          <PageHeader
            title="Rede de Energia"
            subtitle="Disjuntor Tuya de cada kitnet -- consumo, limite e corte"
            actions={
              <Button
                variant="secondary"
                onClick={carregar}
                loading={carregando}
                leftIcon={<RefreshCw size={16} />}
              >
                Atualizar
              </Button>
            }
          />

          <DisjuntoresPendentes
            kitnets={kitnets}
            podeGerenciar={podeGerenciar}
            onInstalado={carregar}
          />

          {/* Resumo rápido */}
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 md:gap-6 mb-8">

            <ResumoCard cor="emerald" label="Normal" valor={resumo.verde} />
            <ResumoCard cor="amber" label="Perto do limite" valor={resumo.amarelo} />
            <ResumoCard cor="red" label="No limite/excedido" valor={resumo.vermelho} />
            <ResumoCard cor="slate" label="Sem disjuntor" valor={resumo.semDisjuntor} />

          </div>

          {/* Mesmo cartão "Filtros" padrão do resto do sistema (Kitnets,
              Financeiro, Contratos) -- pedido do usuário em 03/12/2026
              pra achar uma kitnet rápido em vez de rolar as 117. Sem
              filtro de período: aqui é status AO VIVO, não uma lista
              histórica com data. */}
          <div className="bg-[var(--surface)] backdrop-blur-[24px] rounded-2xl border border-[var(--border-token)] p-6 mb-6">

            <div className="mb-6">
              <h2 className="text-xl font-bold text-[var(--text)]">Filtros</h2>
              <p className="text-[var(--text-subtle)] mt-1">Localize rapidamente qualquer kitnet.</p>
            </div>

            <div className="mb-5">
              <label className="block text-xs text-[var(--text-faint)] mb-1.5">Pesquisar</label>
              <SearchInput
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Nome, número ou residência..."
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">

              <div>
                <label className="block text-xs text-[var(--text-faint)] mb-1.5">Residência</label>
                <ResidenciaFiltro
                  compact
                  value={residenciaSelecionada}
                  onChange={setResidenciaSelecionada}
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--text-faint)] mb-1.5">Status</label>
                <select
                  value={statusFiltro}
                  onChange={(e) => setStatusFiltro(e.target.value)}
                  className="w-full h-11 border border-[var(--border-token)] bg-[var(--surface-2)] text-[var(--text)] rounded-xl px-3 text-sm"
                >
                  <option value="" className="bg-[#1b2430]">Todos os status</option>
                  <option value="VERDE" className="bg-[#1b2430]">Normal</option>
                  <option value="AMARELO" className="bg-[#1b2430]">Perto do limite</option>
                  <option value="VERMELHO" className="bg-[#1b2430]">No limite/excedido</option>
                  <option value="SEM_DISJUNTOR" className="bg-[#1b2430]">Sem disjuntor</option>
                </select>
              </div>

            </div>

          </div>

          {erro && (
            <div className="mb-6 rounded-2xl border border-red-500/30 bg-red-500/10 px-5 py-4 text-sm text-red-400">
              {erro}
            </div>
          )}

          {carregando && kitnets.length === 0 ? (

            <div className="flex justify-center py-32">
              <p className="text-[var(--text-subtle)] text-lg">Carregando...</p>
            </div>

          ) : kitnetsFiltradas.length === 0 ? (

            <div className="py-16 text-center text-[var(--text-faint)]">
              Nenhuma kitnet encontrada com esses filtros.
            </div>

          ) : (

            <div className="space-y-3">

              {kitnetsFiltradas.map((kitnet) => {

                const expandida = expandidas.has(kitnet.id);
                const cores = CORES_STATUS[kitnet.status] || null;
                const percentual = Math.min(100, Math.round((kitnet.percentual || 0) * 100));

                return (

                  <div
                    key={kitnet.id}
                    className="rounded-2xl border border-[var(--border-token)] bg-[var(--surface)] overflow-hidden"
                  >

                    <button
                      onClick={() => alternarExpandida(kitnet.id)}
                      className="w-full flex items-center gap-4 px-5 py-4 text-left hover:bg-[var(--surface-2)] transition"
                    >

                      <div className="w-36 shrink-0">
                        <p className="font-semibold text-[var(--text)] truncate">
                          {kitnet.unidadeNome} -- {kitnet.numero}
                        </p>
                      </div>

                      {!kitnet.disjuntorDeviceId ? (

                        <span className="flex items-center gap-2 text-xs text-[var(--text-faint)]">
                          <WifiOff size={14} />
                          Sem disjuntor conectado
                        </span>

                      ) : (

                        <>
                          <div className="flex-1 min-w-0">
                            <MedidorEnergia
                              percentual={kitnet.limiteEnergiaKwh ? percentual : null}
                              status={kitnet.status}
                            />
                          </div>

                          <span className={`text-xs font-semibold shrink-0 ${cores?.texto || "text-[var(--text-faint)]"}`}>
                            {kitnet.limiteEnergiaKwh
                              ? `${kitnet.consumoCicloKwh?.toFixed(1) ?? "--"} / ${kitnet.limiteEnergiaKwh} kWh`
                              : "Sem limite definido"}
                          </span>

                          <span
                            className={`
                              inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold shrink-0
                              ${kitnet.ligado ? "bg-emerald-500/10 text-emerald-400" : "bg-[var(--text-faint)]/10 text-[var(--text-faint)]"}
                            `}
                          >
                            <Power size={12} />
                            {kitnet.online === false ? "Offline" : kitnet.ligado ? "Ligado" : "Desligado"}
                          </span>
                        </>

                      )}

                      {expandida ? <ChevronUp size={18} className="shrink-0 text-[var(--text-faint)]" /> : <ChevronDown size={18} className="shrink-0 text-[var(--text-faint)]" />}

                    </button>

                    {expandida && (

                      <div className="px-5 pb-5 pt-1 border-t border-[var(--border-token)]">

                        {!kitnet.disjuntorDeviceId ? (

                          <p className="text-sm text-[var(--text-subtle)] pt-4">
                            Conecte o disjuntor físico dessa kitnet na Tuya e preencha o Device ID na edição da kitnet pra aparecer aqui.
                          </p>

                        ) : (

                          <div className="pt-4 space-y-4">

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                              <LeituraMini icon={<Zap size={14} />} label="Tensão" valor={kitnet.tensao} unidade="V" />
                              <LeituraMini icon={<Activity size={14} />} label="Corrente" valor={kitnet.corrente} unidade="A" />
                              <LeituraMini icon={<Gauge size={14} />} label="Potência" valor={kitnet.potencia} unidade="W" />
                              <LeituraMini icon={<Thermometer size={14} />} label="Temperatura" valor={kitnet.temperaturaC} unidade="°C" />
                            </div>

                            {kitnet.limiteEnergiaKwh && kitnet.percentual >= 1 && (
                              <p className="text-xs font-semibold text-red-400">
                                Já excedeu o limite em {((kitnet.consumoCicloKwh || 0) - kitnet.limiteEnergiaKwh).toFixed(1)} kWh -- cobrança do excedente gerada automaticamente.
                              </p>
                            )}

                            <div className="flex flex-wrap items-center gap-3">

                              {podeControlar && (
                                <Button
                                  variant={kitnet.ligado ? "danger" : "primary"}
                                  size="sm"
                                  loading={acionando === kitnet.id}
                                  leftIcon={<Power size={14} />}
                                  onClick={() =>
                                    kitnet.ligado ? setKitnetParaDesligar(kitnet) : ligar(kitnet)
                                  }
                                >
                                  {kitnet.ligado ? "Desligar" : "Ligar"}
                                </Button>
                              )}

                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => router.push(`/kitnets/${kitnet.id}/energia`)}
                              >
                                Ver detalhes da kitnet
                              </Button>

                            </div>

                          </div>

                        )}

                      </div>

                    )}

                  </div>

                );

              })}

            </div>

          )}

          <DesligarDisjuntorModal
            isOpen={!!kitnetParaDesligar}
            onClose={() => setKitnetParaDesligar(null)}
            onConfirmar={desligar}
          />

        </PageContainer>

      </Page>

    </MainLayout>

  );
}

// Medidor tipo painel elétrico -- a faixa inteira já nasce colorida
// (verde até 70%, amarelo até 100%), com um marcador mostrando onde
// está o consumo atual. Antes era só um preenchimento proporcional ao
// %, que em consumo baixo (ex.: 0%) ficava com largura zero -- parecia
// quebrado/vazio em vez de mostrar "tudo bem, tá no verde" (bug
// relatado pelo usuário em 03/12/2026). Sem limite definido = faixa
// cinza neutra, sem marcador.
function MedidorEnergia({ percentual, status }) {

  if (percentual === null) {
    return <div className="h-3 rounded-full bg-[var(--surface-2)]" />;
  }

  const excedido = status === "vermelho";
  const posicao = Math.min(100, Math.max(0, percentual));

  return (
    <div
      className="relative h-3 rounded-full overflow-hidden"
      style={
        excedido
          ? undefined
          : { background: "linear-gradient(to right, #10b981 0%, #10b981 70%, #f59e0b 70%, #f59e0b 100%)" }
      }
    >

      {excedido && (
        <div className="absolute inset-0 bg-red-500 animate-pulse" />
      )}

      {!excedido && (
        <div
          className="absolute top-1/2 -translate-y-1/2 w-1 h-4 rounded-full bg-white shadow-[0_0_4px_rgba(0,0,0,.6)]"
          style={{ left: `calc(${posicao}% - 2px)` }}
        />
      )}

    </div>
  );

}

// Classes completas, nunca interpoladas -- o Tailwind precisa ver a
// string inteira no código pra gerar o CSS; "border-emerald-500/20"
// escrito como `border-${cor}-500/20` nunca vira classe nenhuma no
// build de produção (fica sem estilo, silenciosamente).
// Mesmo padrão visual dos cartões de resumo das Vistorias
// (VistoriaResumo.jsx) -- pedido do usuário em 03/12/2026. Classes
// completas, nunca interpoladas (ver comentário de antes sobre o
// Tailwind JIT não gerar `bg-${cor}-500/10` em produção).
const CORES_RESUMO = {
  emerald: { fundo: "bg-emerald-500/10", texto: "text-emerald-400" },
  amber: { fundo: "bg-amber-500/10", texto: "text-amber-400" },
  red: { fundo: "bg-red-500/10", texto: "text-red-400" },
  slate: { fundo: "bg-slate-500/10", texto: "text-slate-400" },
};

function ResumoCard({ cor, label, valor }) {
  const cores = CORES_RESUMO[cor];
  return (
    <div className="rounded-2xl border bg-[var(--surface)] border-[var(--border-token)] text-left p-4 md:p-6">
      <div className="flex items-center gap-3">

        <div
          className={`w-10 h-10 md:w-12 md:h-12 shrink-0 rounded-xl flex items-center justify-center text-base md:text-lg font-black ${cores.fundo} ${cores.texto}`}
        >
          {valor}
        </div>

        <p className="text-sm truncate text-[var(--text-subtle)]">{label}</p>

      </div>
    </div>
  );
}

function LeituraMini({ icon, label, valor, unidade }) {
  return (
    <div className="flex items-center gap-2 rounded-xl bg-[var(--surface-2)] px-3 py-2">
      <span className="text-emerald-400">{icon}</span>
      <div className="min-w-0">
        <p className="text-[11px] text-[var(--text-faint)] leading-none">{label}</p>
        <p className="text-sm font-semibold text-[var(--text)] leading-tight">
          {valor != null ? `${Number(valor).toFixed(1)} ${unidade}` : "--"}
        </p>
      </div>
    </div>
  );
}
