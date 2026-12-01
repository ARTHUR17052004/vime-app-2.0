"use client";

import { useEffect, useState, useCallback } from "react";
import { Power, RefreshCw, Zap, Gauge, Thermometer, Activity } from "lucide-react";

import MainLayout from "../components/layout/MainLayout";
import Page from "../components/ui/Page";
import PageContainer from "../components/ui/PageContainer";
import PageHeader from "../components/ui/PageHeader";
import Button from "../components/ui/Button";
import SemPermissao from "../components/ui/SemPermissao";

import DesligarDisjuntorModal from "../components/disjuntores/DesligarDisjuntorModal";

import { DisjuntorService } from "../../services/disjuntores.service";
import { usePermissao } from "../../hooks/usePermissao";

// Ferramenta de teste rápido, provisória -- só pra validar a
// integração com a Tuya enquanto o usuário desenha a tela definitiva.
// Device ID fixo porque só existe 1 disjuntor linkado até agora (ver
// Tuya IoT Platform > Cloud > Vime App - Disjuntores > Devices).
const DEVICE_ID = "ebde8c3628b3402d5ellik";

export default function DisjuntoresPage() {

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
      const resposta = await DisjuntorService.status(DEVICE_ID);
      setStatus(resposta.data);

    } catch (err) {

      setErro(err.message || "Erro ao consultar o disjuntor.");

    } finally {

      setCarregando(false);

    }

  }, []);

  // A Tuya demora uns segundos pra propagar o novo status pra consulta
  // (a leitura logo após o comando às vezes ainda vem com o estado
  // antigo) -- confirma de novo um pouco depois, só em segundo plano.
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

      await DisjuntorService.ligar(DEVICE_ID);

      // Resposta otimista -- o comando já foi aceito pela Tuya, mas a
      // nuvem demora um pouco pra refletir o novo status/leituras numa
      // consulta (ficava uns segundos mostrando o estado antigo até o
      // "Atualizar" manual). Vira o badge na hora, e confirma com os
      // números de verdade (potência, corrente etc.) logo em seguida.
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

      await DisjuntorService.desligar(DEVICE_ID, senhaConfirmacao);

      setStatus((atual) => (atual ? { ...atual, ligado: false } : atual));
      atualizarComAtraso();

    } finally {

      setAcionando(false);

    }

  };

  if (!podeVisualizar) {
    return <SemPermissao />;
  }

  return (

    <MainLayout>

      <Page>

        <PageContainer>

          <PageHeader
            title="Disjuntor"
            subtitle="Teste rápido -- liga/desliga e leituras ao vivo"
            actions={
              <Button
                variant="secondary"
                onClick={carregarStatus}
                loading={carregando}
                leftIcon={<RefreshCw size={16} />}
              >
                Atualizar
              </Button>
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
                Consultando disjuntor...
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

              {/* Leituras */}
              <div className="grid grid-cols-2 sm:grid-cols-3">

                <Leitura icon={<Zap size={18} />} label="Tensão" valor={status.tensao} unidade="V" />
                <Leitura icon={<Activity size={18} />} label="Corrente" valor={status.corrente} unidade="A" />
                <Leitura icon={<Gauge size={18} />} label="Potência" valor={status.potencia} unidade="W" />
                <Leitura icon={<Zap size={18} />} label="Consumo acumulado" valor={status.consumoAcumuladoKwh} unidade="kWh" />
                <Leitura icon={<Thermometer size={18} />} label="Temperatura" valor={status.temperaturaC} unidade="°C" />
                <Leitura icon={<Activity size={18} />} label="Corrente de fuga" valor={status.correnteFugaMA} unidade="mA" />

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
          {valor != null ? `${valor} ${unidade}` : "--"}
        </p>
      </div>
    </div>
  );
}
