"use client";

import { useState } from "react";
import { Lock, Unlock, RefreshCw, BatteryMedium, DoorOpen, ShieldAlert } from "lucide-react";

import MainLayout from "../components/layout/MainLayout";
import Page from "../components/ui/Page";
import PageContainer from "../components/ui/PageContainer";
import PageHeader from "../components/ui/PageHeader";
import Button from "../components/ui/Button";
import Input from "../components/ui/Input";
import SemPermissao from "../components/ui/SemPermissao";

import DestrancarFechaduraModal from "../components/fechaduras/DestrancarFechaduraModal";

import { FechaduraService } from "../../services/fechaduras.service";
import { usePermissao } from "../../hooks/usePermissao";

// Ferramenta de teste rápido, provisória -- mesma ideia da página
// /disjuntores quando ainda só existia 1 aparelho linkado. Aqui o
// Device ID é digitado na própria tela (em vez de fixo no código)
// porque ainda não existe nenhuma fechadura linkada ao projeto Tuya --
// depois que o usuário conectar a primeira, dá pra fixar igual lá.
export default function FechadurasPage() {

  const podeVisualizar = usePermissao("fechaduras.visualizar");
  const podeControlar = usePermissao("fechaduras.controlar");

  const [deviceId, setDeviceId] = useState("");
  const [status, setStatus] = useState(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [acionando, setAcionando] = useState(false);
  const [modalDestrancarAberto, setModalDestrancarAberto] = useState(false);

  const carregarStatus = async () => {

    if (!deviceId.trim()) {
      setErro("Informe o Device ID da fechadura.");
      return;
    }

    setCarregando(true);
    setErro("");

    try {

      const resposta = await FechaduraService.status(deviceId.trim());
      setStatus(resposta.data);

    } catch (err) {

      setErro(err.message || "Erro ao consultar a fechadura.");

    } finally {

      setCarregando(false);

    }

  };

  // A Tuya demora uns segundos pra propagar o novo status pra consulta
  // -- mesmo comportamento já visto no disjuntor.
  const atualizarComAtraso = () => {
    setTimeout(carregarStatus, 2500);
  };

  const trancar = async () => {

    setAcionando(true);
    setErro("");

    try {

      await FechaduraService.trancar(deviceId.trim());
      atualizarComAtraso();

    } catch (err) {

      setErro(err.message || "Erro ao trancar.");

    } finally {

      setAcionando(false);

    }

  };

  const destrancar = async (senhaConfirmacao) => {

    setAcionando(true);

    try {

      await FechaduraService.destrancar(deviceId.trim(), senhaConfirmacao);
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
            title="Fechadura"
            subtitle="Teste rápido -- tranca/destranca e leituras ao vivo"
          />

          <div className="mt-6 flex flex-col sm:flex-row gap-3 items-start sm:items-end">

            <div className="w-full sm:w-96">
              <Input
                label="Device ID (Tuya)"
                value={deviceId}
                onChange={(e) => setDeviceId(e.target.value)}
                placeholder="Ex.: ebde8c3628b3402d5ellik"
              />
            </div>

            <Button
              variant="secondary"
              onClick={carregarStatus}
              loading={carregando}
              leftIcon={<RefreshCw size={16} />}
            >
              Consultar
            </Button>

          </div>

          {erro && (
            <div className="mt-6 rounded-2xl border border-red-500/30 bg-red-500/10 px-5 py-4 text-sm text-red-400">
              {erro}
            </div>
          )}

          {status && (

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

              <div className="flex flex-col items-center gap-5 px-8 py-10 border-b border-[var(--border-token)]">

                <span
                  className={`
                    inline-flex items-center gap-2
                    rounded-full px-4 py-1.5
                    text-sm font-semibold
                    ${
                      status.trancada
                        ? "bg-emerald-500/15 text-emerald-400"
                        : "bg-amber-500/15 text-amber-400"
                    }
                  `}
                >
                  {status.trancada ? <Lock size={16} /> : <Unlock size={16} />}
                  {status.trancada ? "Trancada" : "Destrancada"}
                </span>

                {podeControlar && (
                  <div className="flex gap-3">

                    <Button
                      variant="primary"
                      size="lg"
                      loading={acionando}
                      onClick={trancar}
                      leftIcon={<Lock size={20} />}
                    >
                      Trancar
                    </Button>

                    <Button
                      variant="danger"
                      size="lg"
                      loading={acionando}
                      onClick={() => setModalDestrancarAberto(true)}
                      leftIcon={<Unlock size={20} />}
                    >
                      Destrancar
                    </Button>

                  </div>
                )}

                <p className="text-xs text-[var(--text-faint)] max-w-md text-center">
                  &quot;Trancada&quot; é uma leitura best-effort (os nomes dos DPs variam por modelo de fechadura) -- confira o bloco &quot;bruto&quot; abaixo contra o app Tuya Smart antes de confiar nesse rótulo.
                </p>

              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3">

                <Leitura icon={<BatteryMedium size={18} />} label="Bateria" valor={status.bateriaPercentual} unidade="%" />
                <Leitura icon={<BatteryMedium size={18} />} label="Nível de bateria" valor={status.bateriaNivel} unidade="" />
                <Leitura icon={<DoorOpen size={18} />} label="Porta aberta" valor={status.portaAberta === null ? null : (status.portaAberta ? "Sim" : "Não")} unidade="" />
                <Leitura icon={<ShieldAlert size={18} />} label="Alerta" valor={status.alerta} unidade="" />
                <Leitura icon={<ShieldAlert size={18} />} label="Coação (hijack)" valor={status.sequestro ? "Sim" : "Não"} unidade="" />

              </div>

              <details className="px-6 py-4 border-t border-[var(--border-token)]">
                <summary className="cursor-pointer text-sm text-[var(--text-subtle)]">DPs brutos (pra conferir os nomes reais desse modelo)</summary>
                <pre className="mt-3 text-xs text-[var(--text-faint)] overflow-x-auto">
                  {JSON.stringify(status.bruto, null, 2)}
                </pre>
              </details>

            </div>

          )}

          <DestrancarFechaduraModal
            isOpen={modalDestrancarAberto}
            onClose={() => setModalDestrancarAberto(false)}
            onConfirmar={destrancar}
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
          {valor !== null && valor !== undefined && valor !== "" ? `${valor}${unidade ? " " + unidade : ""}` : "--"}
        </p>
      </div>
    </div>
  );
}
