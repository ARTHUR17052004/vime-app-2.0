"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { Power, RefreshCw, Zap, Gauge, Thermometer, Activity, ArrowLeft, Router } from "lucide-react";

import MainLayout from "../../../components/layout/MainLayout";
import Page from "../../../components/ui/Page";
import PageContainer from "../../../components/ui/PageContainer";
import PageHeader from "../../../components/ui/PageHeader";
import Button from "../../../components/ui/Button";
import SemPermissao from "../../../components/ui/SemPermissao";

import DesligarDisjuntorModal from "../../../components/disjuntores/DesligarDisjuntorModal";

import { EnergiaService } from "../../../../services/energia.service";
import { DisjuntorService } from "../../../../services/disjuntores.service";
import { usePermissao } from "../../../../hooks/usePermissao";

export default function KitnetEnergiaPage() {

  const params = useParams();
  const router = useRouter();

  const podeVisualizar = usePermissao("disjuntores.visualizar");
  const podeControlar = usePermissao("disjuntores.controlar");

  const [status, setStatus] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [acionando, setAcionando] = useState(false);
  const [modalDesligarAberto, setModalDesligarAberto] = useState(false);

  const carregarStatus = useCallback(async () => {

    try {

      setErro("");
      const resposta = await EnergiaService.statusKitnet(params.id);
      setStatus(resposta.data);

    } catch (err) {

      setErro(err.message || "Erro ao consultar a kitnet.");

    } finally {

      setCarregando(false);

    }

  }, [params.id]);

  // A Tuya demora uns segundos pra propagar o novo status pra consulta
  // -- confirma de novo um pouco depois, só em segundo plano (mesmo
  // padrão da ferramenta de teste original, ver disjuntores/page.js).
  const atualizarComAtraso = () => {
    setTimeout(carregarStatus, 2500);
  };

  useEffect(() => {

    // eslint-disable-next-line react-hooks/set-state-in-effect
    carregarStatus();

  }, [carregarStatus]);

  const ligar = async () => {

    setAcionando(true);
    setErro("");

    try {

      await DisjuntorService.ligar(status.disjuntorDeviceId);

      setStatus((atual) => (atual ? { ...atual, ligado: true } : atual));
      atualizarComAtraso();

    } catch (err) {

      setErro(err.message || "Erro ao ligar.");

    } finally {

      setAcionando(false);

    }

  };

  const desligar = async (senhaConfirmacao) => {

    setAcionando(true);

    try {

      await DisjuntorService.desligar(status.disjuntorDeviceId, senhaConfirmacao);

      setStatus((atual) => (atual ? { ...atual, ligado: false } : atual));
      atualizarComAtraso();

    } finally {

      setAcionando(false);

    }

  };

  if (!podeVisualizar) {
    return <SemPermissao />;
  }

  const corDoStatus = {
    verde: "text-emerald-400 border-emerald-500/30 bg-emerald-500/10",
    amarelo: "text-amber-400 border-amber-500/30 bg-amber-500/10",
    vermelho: "text-red-400 border-red-500/30 bg-red-500/10",
  };

  return (

    <MainLayout>

      <Page>

        <PageContainer>

          <PageHeader
            title={status ? `Energia -- ${status.unidadeNome || ""} ${status.numero || ""}` : "Energia"}
            subtitle="Disjuntor Tuya dessa kitnet"
            actions={
              <>
                <Button
                  variant="secondary"
                  leftIcon={<ArrowLeft size={16} />}
                  onClick={() => router.push(`/kitnets/${params.id}`)}
                >
                  Voltar
                </Button>
                <Button
                  variant="secondary"
                  leftIcon={<Router size={16} />}
                  onClick={() => router.push("/rede-de-energia")}
                >
                  Rede de Energia
                </Button>
                <Button
                  variant="secondary"
                  onClick={carregarStatus}
                  loading={carregando}
                  leftIcon={<RefreshCw size={16} />}
                >
                  Atualizar
                </Button>
              </>
            }
          />

          {erro && (
            <div className="mt-6 rounded-2xl border border-red-500/30 bg-red-500/10 px-5 py-4 text-sm text-red-400">
              {erro}
            </div>
          )}

          {carregando && !status ? (

            <div className="flex justify-center py-32">
              <p className="text-[var(--text-subtle)] text-lg">
                Consultando...
              </p>
            </div>

          ) : status && !status.disjuntorDeviceId ? (

            <div
              className="
                mt-8
                rounded-3xl
                border border-[var(--border-token)]
                bg-[var(--surface)]
                px-8 py-16
                text-center
              "
            >
              <Zap size={40} className="mx-auto mb-4 text-[var(--text-faint)]" />
              <p className="text-lg font-semibold text-[var(--text)]">
                Essa kitnet ainda não tem disjuntor conectado
              </p>
              <p className="mt-2 text-sm text-[var(--text-subtle)]">
                Depois de instalar e linkar o disjuntor físico na Tuya, preencha o &quot;Device ID da Tuya&quot; na edição dessa kitnet.
              </p>
            </div>

          ) : status && (

            <div
              className="
                mt-8
                rounded-3xl
                border border-[var(--border-token)]
                bg-[var(--surface)]
                shadow-xl
                overflow-hidden
              "
            >

              {!status.online && (
                <div className="px-6 py-3 bg-amber-500/10 border-b border-amber-500/20 text-sm text-amber-400">
                  {status.erro || "Disjuntor sem resposta no momento."}
                </div>
              )}

              {/* Status + botão grande de ligar/desligar */}
              <div className="flex flex-col items-center gap-5 px-8 py-10 border-b border-[var(--border-token)]">

                <span
                  className={`
                    inline-flex items-center gap-2
                    rounded-full px-4 py-1.5
                    text-sm font-semibold
                    ${
                      status.ligado
                        ? "bg-emerald-500/15 text-emerald-400"
                        : "bg-[var(--text-faint)]/15 text-[var(--text-faint)]"
                    }
                  `}
                >
                  <Power size={16} />
                  {status.ligado ? "Ligado" : "Desligado"}
                </span>

                {podeControlar && (
                  <Button
                    variant={status.ligado ? "danger" : "primary"}
                    size="lg"
                    loading={acionando}
                    onClick={() =>
                      status.ligado ? setModalDesligarAberto(true) : ligar()
                    }
                    leftIcon={<Power size={20} />}
                    className="!h-16 !px-10 !text-lg"
                  >
                    {status.ligado ? "Desligar" : "Ligar"}
                  </Button>
                )}

              </div>

              {/* Consumo do ciclo x limite */}
              {status.limiteEnergiaKwh && (

                <div className="px-8 py-6 border-b border-[var(--border-token)]">

                  <div className="flex items-center justify-between mb-2">
                    <p className="text-sm text-[var(--text-subtle)]">Consumo do ciclo</p>
                    <span className={`text-xs font-semibold rounded-full border px-3 py-1 ${corDoStatus[status.status] || ""}`}>
                      {status.consumoCicloKwh != null ? `${status.consumoCicloKwh.toFixed(1)} kWh` : "--"} / {status.limiteEnergiaKwh} kWh
                    </span>
                  </div>

                  <div
                    className="relative h-3 rounded-full overflow-hidden"
                    style={
                      status.status === "vermelho"
                        ? undefined
                        : { background: "linear-gradient(to right, #10b981 0%, #10b981 70%, #f59e0b 70%, #f59e0b 100%)" }
                    }
                  >
                    {status.status === "vermelho" ? (
                      <div className="absolute inset-0 bg-red-500 animate-pulse" />
                    ) : (
                      <div
                        className="absolute top-1/2 -translate-y-1/2 w-1 h-4 rounded-full bg-white shadow-[0_0_4px_rgba(0,0,0,.6)]"
                        style={{ left: `calc(${Math.min(100, Math.max(0, Math.round((status.percentual || 0) * 100)))}% - 2px)` }}
                      />
                    )}
                  </div>

                </div>

              )}

              {/* Leituras */}
              <div className="grid grid-cols-2 sm:grid-cols-3">

                <Leitura icon={<Zap size={18} />} label="Tensão" valor={status.tensao} unidade="V" />
                <Leitura icon={<Activity size={18} />} label="Corrente" valor={status.corrente} unidade="A" />
                <Leitura icon={<Gauge size={18} />} label="Potência" valor={status.potencia} unidade="W" />
                <Leitura icon={<Zap size={18} />} label="Consumo do ciclo" valor={status.consumoCicloKwh} unidade="kWh" />
                <Leitura icon={<Thermometer size={18} />} label="Temperatura" valor={status.temperaturaC} unidade="°C" />

              </div>

            </div>

          )}

          <DesligarDisjuntorModal
            isOpen={modalDesligarAberto}
            onClose={() => setModalDesligarAberto(false)}
            onConfirmar={desligar}
          />

        </PageContainer>

      </Page>

    </MainLayout>

  );
}

function Leitura({ icon, label, valor, unidade }) {
  return (
    <div className="flex items-start gap-3 px-6 py-6 border-b border-r border-[var(--border-token)] last:border-r-0">
      <div className="text-emerald-400 mt-1 shrink-0">
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-sm text-[var(--text-subtle)]">{label}</p>
        <p className="mt-1 text-lg font-semibold text-[var(--text)]">
          {valor != null ? `${Number(valor).toFixed(valor % 1 === 0 ? 0 : 1)} ${unidade}` : "--"}
        </p>
      </div>
    </div>
  );
}
