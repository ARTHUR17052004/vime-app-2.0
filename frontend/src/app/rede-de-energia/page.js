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

import DesligarDisjuntorModal from "../components/disjuntores/DesligarDisjuntorModal";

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

  const [kitnets, setKitnets] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [expandidas, setExpandidas] = useState(new Set());
  const [acionando, setAcionando] = useState(null);
  const [kitnetParaDesligar, setKitnetParaDesligar] = useState(null);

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

          {/* Resumo rápido */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">

            <ResumoCard cor="emerald" label="Normal" valor={resumo.verde} />
            <ResumoCard cor="amber" label="Perto do limite" valor={resumo.amarelo} />
            <ResumoCard cor="red" label="No limite/excedido" valor={resumo.vermelho} />
            <ResumoCard cor="slate" label="Sem disjuntor" valor={resumo.semDisjuntor} />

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

          ) : (

            <div className="space-y-3">

              {kitnets.map((kitnet) => {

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

                            <div className="h-3 rounded-full bg-[var(--surface-2)] overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-700 ${cores?.barra || "bg-[var(--text-faint)]"}`}
                                style={{ width: `${kitnet.limiteEnergiaKwh ? percentual : 0}%` }}
                              />
                            </div>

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

// Classes completas, nunca interpoladas -- o Tailwind precisa ver a
// string inteira no código pra gerar o CSS; "border-emerald-500/20"
// escrito como `border-${cor}-500/20` nunca vira classe nenhuma no
// build de produção (fica sem estilo, silenciosamente).
const CORES_RESUMO = {
  emerald: { caixa: "border-emerald-500/20 bg-emerald-500/5", texto: "text-emerald-400" },
  amber: { caixa: "border-amber-500/20 bg-amber-500/5", texto: "text-amber-400" },
  red: { caixa: "border-red-500/20 bg-red-500/5", texto: "text-red-400" },
  slate: { caixa: "border-slate-500/20 bg-slate-500/5", texto: "text-slate-400" },
};

function ResumoCard({ cor, label, valor }) {
  const cores = CORES_RESUMO[cor];
  return (
    <div className={`rounded-2xl border ${cores.caixa} px-5 py-4`}>
      <p className="text-xs text-[var(--text-subtle)]">{label}</p>
      <p className={`mt-1 text-2xl font-black ${cores.texto}`}>{valor}</p>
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
