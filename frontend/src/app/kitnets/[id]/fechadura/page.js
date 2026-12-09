"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { Lock, Unlock, RefreshCw, BatteryMedium, DoorOpen, ShieldAlert, ArrowLeft, HelpCircle, Fingerprint, KeyRound, CreditCard, Trash2, ShieldCheck } from "lucide-react";

import MainLayout from "../../../components/layout/MainLayout";
import Page from "../../../components/ui/Page";
import PageContainer from "../../../components/ui/PageContainer";
import PageHeader from "../../../components/ui/PageHeader";
import Button from "../../../components/ui/Button";
import SemPermissao from "../../../components/ui/SemPermissao";

import DestrancarFechaduraModal from "../../../components/fechaduras/DestrancarFechaduraModal";
import ExcluirCredencialFechaduraModal from "../../../components/fechaduras/ExcluirCredencialFechaduraModal";

import { FechaduraService } from "../../../../services/fechaduras.service";
import { usePermissao } from "../../../../hooks/usePermissao";

// Mesma ideia de /kitnets/[id]/energia -- acha o Device ID sozinho (não
// precisa mais digitar/colar na mão como na ferramenta de teste
// original em /fechaduras). Pedido do usuário em 08/12/2026.
export default function KitnetFechaduraPage() {

  const params = useParams();
  const router = useRouter();

  const podeVisualizar = usePermissao("fechaduras.visualizar");
  const podeControlar = usePermissao("fechaduras.controlar");

  const [status, setStatus] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [acionando, setAcionando] = useState(false);
  const [modalDestrancarAberto, setModalDestrancarAberto] = useState(false);

  const [credenciais, setCredenciais] = useState(null);
  const [carregandoCredenciais, setCarregandoCredenciais] = useState(false);
  const [erroCredenciais, setErroCredenciais] = useState("");
  const [credencialParaExcluir, setCredencialParaExcluir] = useState(null);

  const carregarStatus = useCallback(async () => {

    try {

      setErro("");
      const resposta = await FechaduraService.statusKitnet(params.id);
      setStatus(resposta.data);

    } catch (err) {

      setErro(err.message || "Erro ao consultar a kitnet.");

    } finally {

      setCarregando(false);

    }

  }, [params.id]);

  // A Tuya demora uns segundos pra propagar o novo status pra consulta
  // -- mesmo comportamento já visto no disjuntor/na ferramenta de teste.
  const atualizarComAtraso = () => {
    setTimeout(carregarStatus, 2500);
  };

  useEffect(() => {

    // eslint-disable-next-line react-hooks/set-state-in-effect
    carregarStatus();

  }, [carregarStatus]);

  const carregarCredenciais = useCallback(async (deviceId) => {

    try {

      setCarregandoCredenciais(true);
      setErroCredenciais("");
      const resposta = await FechaduraService.credenciais(deviceId);
      setCredenciais(resposta.data);

    } catch (err) {

      setErroCredenciais(err.message || "Erro ao consultar as credenciais.");

    } finally {

      setCarregandoCredenciais(false);

    }

  }, []);

  useEffect(() => {

    if (status?.fechaduraDeviceId) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      carregarCredenciais(status.fechaduraDeviceId);
    }

  }, [status?.fechaduraDeviceId, carregarCredenciais]);

  const excluirCredencial = async (senhaConfirmacao) => {

    await FechaduraService.excluirCredencial(status.fechaduraDeviceId, {
      userId: credencialParaExcluir.userId,
      tipo: credencialParaExcluir.tipo,
      unlockSn: credencialParaExcluir.unlockSn,
      senhaConfirmacao,
    });

    await carregarCredenciais(status.fechaduraDeviceId);

  };

  const trancar = async () => {

    setAcionando(true);
    setErro("");

    try {

      await FechaduraService.trancar(status.fechaduraDeviceId);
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

      await FechaduraService.destrancar(status.fechaduraDeviceId, senhaConfirmacao);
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
            title={status ? `Fechadura -- ${status.unidadeNome || ""} ${status.numero || ""}` : "Fechadura"}
            subtitle="Fechadura digital Tuya dessa kitnet"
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

          ) : status && !status.fechaduraDeviceId ? (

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
              <Lock size={40} className="mx-auto mb-4 text-[var(--text-faint)]" />
              <p className="text-lg font-semibold text-[var(--text)]">
                Essa kitnet ainda não tem fechadura conectada
              </p>
              <p className="mt-2 text-sm text-[var(--text-subtle)]">
                Depois de instalar e linkar a fechadura física na Tuya, preencha o &quot;Device ID da Tuya (fechadura)&quot; na edição dessa kitnet.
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
                  {status.erro || "Fechadura sem resposta no momento."}
                </div>
              )}

              <div className="flex flex-col items-center gap-5 px-8 py-10 border-b border-[var(--border-token)]">

                <SeloTrancada trancada={status.trancada} />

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
                  &quot;Trancada&quot; é uma leitura best-effort (os nomes dos DPs variam por modelo de fechadura) -- confira os DPs brutos abaixo contra o app Tuya Smart antes de confiar nesse rótulo.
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

          {status && status.fechaduraDeviceId && (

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

              <div className="px-6 py-4 border-b border-[var(--border-token)]">
                <h3 className="text-base font-semibold text-[var(--text)]">
                  Digitais, senhas e cartões cadastrados
                </h3>
                <p className="mt-1 text-xs text-[var(--text-faint)]">
                  Cadastrar uma nova digital/senha só é possível no teclado/leitor físico da fechadura -- depois de cadastrada, ela aparece aqui automaticamente. Por aqui só é possível excluir.
                </p>
              </div>

              {erroCredenciais && (
                <div className="px-6 py-3 bg-red-500/10 border-b border-red-500/20 text-sm text-red-400">
                  {erroCredenciais}
                </div>
              )}

              {carregandoCredenciais && !credenciais ? (

                <div className="px-6 py-10 text-center text-sm text-[var(--text-subtle)]">
                  Consultando...
                </div>

              ) : credenciais && credenciais.length === 0 ? (

                <div className="px-6 py-10 text-center text-sm text-[var(--text-subtle)]">
                  Nenhuma digital, senha ou cartão cadastrado ainda.
                </div>

              ) : credenciais && (

                <ul>
                  {credenciais.map((credencial) => (
                    <LinhaCredencial
                      key={`${credencial.tipo}-${credencial.userId}-${credencial.unlockSn}`}
                      credencial={credencial}
                      podeExcluir={podeControlar}
                      onExcluir={() => setCredencialParaExcluir(credencial)}
                    />
                  ))}
                </ul>

              )}

            </div>

          )}

          <DestrancarFechaduraModal
            isOpen={modalDestrancarAberto}
            onClose={() => setModalDestrancarAberto(false)}
            onConfirmar={destrancar}
          />

          <ExcluirCredencialFechaduraModal
            isOpen={!!credencialParaExcluir}
            credencial={credencialParaExcluir}
            onClose={() => setCredencialParaExcluir(null)}
            onConfirmar={excluirCredencial}
          />

        </PageContainer>

      </Page>

    </MainLayout>

  );
}

// trancada vem null quando esse modelo não reporta o DP de estado --
// nesses casos NUNCA assume "Destrancada" por padrão (enganoso, parece
// um alerta de segurança sem ser) -- mostra que não dá pra saber.
function SeloTrancada({ trancada }) {

  if (trancada === null || trancada === undefined) {
    return (
      <span className="inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-semibold bg-[var(--text-faint)]/15 text-[var(--text-faint)]">
        <HelpCircle size={16} />
        Status desconhecido
      </span>
    );
  }

  return (
    <span
      className={`
        inline-flex items-center gap-2
        rounded-full px-4 py-1.5
        text-sm font-semibold
        ${trancada ? "bg-emerald-500/15 text-emerald-400" : "bg-amber-500/15 text-amber-400"}
      `}
    >
      {trancada ? <Lock size={16} /> : <Unlock size={16} />}
      {trancada ? "Trancada" : "Destrancada"}
    </span>
  );

}

const TIPO_INFO = {
  fingerprint: { label: "Digital", icon: <Fingerprint size={18} /> },
  password: { label: "Senha", icon: <KeyRound size={18} /> },
  card: { label: "Cartão", icon: <CreditCard size={18} /> },
};

function LinhaCredencial({ credencial, podeExcluir, onExcluir }) {

  const info = TIPO_INFO[credencial.tipo] || { label: credencial.tipo, icon: <KeyRound size={18} /> };

  return (
    <li className="flex items-center gap-4 px-6 py-4 border-b border-[var(--border-token)] last:border-b-0">

      <div className="text-emerald-400 shrink-0">
        {info.icon}
      </div>

      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-[var(--text)] flex items-center gap-2">
          {credencial.nome || `${info.label} sem nome`}
          {credencial.admin && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 text-emerald-400 px-2 py-0.5 text-[10px] font-semibold">
              <ShieldCheck size={11} />
              Admin
            </span>
          )}
        </p>
        <p className="text-xs text-[var(--text-faint)]">
          {info.label} {credencial.nomeUsuario ? `-- cadastrada por ${credencial.nomeUsuario}` : ""}
        </p>
      </div>

      {podeExcluir && (
        <button
          type="button"
          onClick={onExcluir}
          className="shrink-0 p-2 rounded-xl text-red-400 hover:bg-red-500/10"
          title="Excluir"
        >
          <Trash2 size={17} />
        </button>
      )}

    </li>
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
