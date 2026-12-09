"use client";

import { useEffect, useState, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  Lock,
  Unlock,
  RefreshCw,
  BatteryMedium,
  DoorOpen,
  ShieldAlert,
  ArrowLeft,
  HelpCircle,
  Fingerprint,
  KeyRound,
  CreditCard,
  Trash2,
  Smartphone,
  History,
  Users,
  EyeOff,
  Eye,
  ShieldX,
  ShieldCheck,
} from "lucide-react";

import MainLayout from "../../../components/layout/MainLayout";
import Page from "../../../components/ui/Page";
import PageContainer from "../../../components/ui/PageContainer";
import PageHeader from "../../../components/ui/PageHeader";
import Button from "../../../components/ui/Button";
import SemPermissao from "../../../components/ui/SemPermissao";

import DestrancarFechaduraModal from "../../../components/fechaduras/DestrancarFechaduraModal";
import ExcluirCredencialFechaduraModal from "../../../components/fechaduras/ExcluirCredencialFechaduraModal";
import LiberarCredencialFechaduraModal from "../../../components/fechaduras/LiberarCredencialFechaduraModal";

import { FechaduraService } from "../../../../services/fechaduras.service";
import { usePermissao } from "../../../../hooks/usePermissao";

// Mesma ideia de /kitnets/[id]/energia -- acha o Device ID sozinho (não
// precisa mais digitar/colar na mão como na ferramenta de teste
// original em /fechaduras). Pedido do usuário em 08/12/2026. Abas
// Status/Acessos/Usuários por fechadura (não um "geralzão" entre
// todas) -- pedido do usuário em 09/12/2026.
export default function KitnetFechaduraPage() {

  const params = useParams();
  const router = useRouter();

  const podeVisualizar = usePermissao("fechaduras.visualizar");
  const podeControlar = usePermissao("fechaduras.controlar");

  const [aba, setAba] = useState("status");

  const [status, setStatus] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [acionando, setAcionando] = useState(false);
  const [modalDestrancarAberto, setModalDestrancarAberto] = useState(false);

  const [credenciais, setCredenciais] = useState(null);
  const [carregandoCredenciais, setCarregandoCredenciais] = useState(false);
  const [erroCredenciais, setErroCredenciais] = useState("");
  const [credencialParaExcluir, setCredencialParaExcluir] = useState(null);
  const [credencialParaLiberar, setCredencialParaLiberar] = useState(null);
  const [mostrarAdmin, setMostrarAdmin] = useState(false);

  const [acessos, setAcessos] = useState(null);
  const [carregandoAcessos, setCarregandoAcessos] = useState(false);
  const [erroAcessos, setErroAcessos] = useState("");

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

  const carregarAcessos = useCallback(async (deviceId) => {

    try {

      setCarregandoAcessos(true);
      setErroAcessos("");
      const resposta = await FechaduraService.acessos(deviceId);
      setAcessos(resposta.data);

    } catch (err) {

      setErroAcessos(err.message || "Erro ao consultar o histórico.");

    } finally {

      setCarregandoAcessos(false);

    }

  }, []);

  // Carrega cada aba só quando o usuário entra nela pela primeira vez
  // -- evita bater nas 3 chamadas da Tuya (status + credenciais +
  // acessos) toda vez que a tela abre, já que só "Status" é usado na
  // maioria das vezes.
  useEffect(() => {

    if (!status?.fechaduraDeviceId) return;

    if (aba === "usuarios" && credenciais === null) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- carga sob demanda ao trocar de aba, não é o "primeiro render"
      carregarCredenciais(status.fechaduraDeviceId);
    }

    if (aba === "acessos" && acessos === null) {
      carregarAcessos(status.fechaduraDeviceId);
    }

  }, [aba, status?.fechaduraDeviceId, credenciais, acessos, carregarCredenciais, carregarAcessos]);

  const excluirCredencial = async (senhaConfirmacao) => {

    await FechaduraService.excluirCredencial(status.fechaduraDeviceId, {
      userId: credencialParaExcluir.userId,
      tipo: credencialParaExcluir.tipo,
      unlockSn: credencialParaExcluir.unlockSn,
      senhaConfirmacao,
    });

    await carregarCredenciais(status.fechaduraDeviceId);

  };

  const alternarAdmin = async (credencial) => {

    await FechaduraService.marcarAdminCredencial(status.fechaduraDeviceId, {
      userId: credencial.userId,
      tipo: credencial.tipo,
      unlockSn: credencial.unlockSn,
      ehAdmin: !credencial.ehAdmin,
    });

    await carregarCredenciais(status.fechaduraDeviceId);

  };

  // Bloquear é a direção segura (só tira o acesso, sem senha -- mesma
  // lógica do "ligar" do disjuntor). Liberar passa pelo modal de senha
  // (LiberarCredencialFechaduraModal).
  const bloquearCredencial = async (credencial) => {

    await FechaduraService.alterarBloqueioCredencial(status.fechaduraDeviceId, {
      userId: credencial.userId,
      tipo: credencial.tipo,
      unlockSn: credencial.unlockSn,
      bloqueado: true,
    });

    await carregarCredenciais(status.fechaduraDeviceId);

  };

  const liberarCredencial = async (senhaConfirmacao) => {

    await FechaduraService.alterarBloqueioCredencial(status.fechaduraDeviceId, {
      userId: credencialParaLiberar.userId,
      tipo: credencialParaLiberar.tipo,
      unlockSn: credencialParaLiberar.unlockSn,
      bloqueado: false,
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

  const credenciaisVisiveis = (credenciais || []).filter((c) => mostrarAdmin || !c.ehAdmin);
  const credenciaisAdmin = (credenciais || []).filter((c) => c.ehAdmin);
  const resumoUsuarios = (credenciais || []).reduce(
    (acc, c) => {
      if (c.ehAdmin) return acc;
      acc.total++;
      if (c.tipo === "fingerprint") acc.digitais++;
      else if (c.tipo === "password") acc.senhas++;
      else if (c.tipo === "card") acc.cartoes++;
      return acc;
    },
    { total: 0, digitais: 0, senhas: 0, cartoes: 0 }
  );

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

            <>

              <div
                className="
                  flex flex-wrap gap-2
                  rounded-2xl
                  border border-[var(--border-token)]
                  bg-[var(--surface)]
                  p-1.5
                  mt-6 mb-6
                "
              >

                {[
                  { id: "status", label: "Status", icon: <Lock size={15} /> },
                  { id: "acessos", label: "Acessos", icon: <History size={15} /> },
                  { id: "usuarios", label: "Usuários", icon: <Users size={15} /> },
                ].map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setAba(item.id)}
                    className={`
                      flex-1
                      min-w-[7rem]
                      inline-flex items-center justify-center gap-1.5
                      rounded-xl
                      px-4 py-2.5
                      text-sm font-semibold
                      transition
                      ${
                        aba === item.id
                          ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                          : "text-[var(--text-subtle)] hover:bg-[var(--surface-2)] border border-transparent"
                      }
                    `}
                  >
                    {item.icon}
                    {item.label}
                  </button>
                ))}

              </div>

              {aba === "status" && (

                <div
                  className="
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

              {aba === "acessos" && (

                <div className="rounded-3xl border border-[var(--border-token)] bg-[var(--surface)] overflow-hidden">

                  <div className="px-6 py-4 border-b border-[var(--border-token)]">
                    <h3 className="text-base font-semibold text-[var(--text)]">
                      Histórico de acessos
                    </h3>
                    <p className="mt-1 text-xs text-[var(--text-faint)]">
                      Últimos 30 dias -- destravamentos (digital/senha/cartão/app) e alarmes que a própria fechadura registra.
                    </p>
                  </div>

                  {erroAcessos && (
                    <div className="px-6 py-3 bg-red-500/10 border-b border-red-500/20 text-sm text-red-400">
                      {erroAcessos}
                    </div>
                  )}

                  {carregandoAcessos && !acessos ? (

                    <div className="px-6 py-10 text-center text-sm text-[var(--text-subtle)]">
                      Consultando...
                    </div>

                  ) : acessos && acessos.length === 0 ? (

                    <div className="px-6 py-10 text-center text-sm text-[var(--text-subtle)]">
                      Nenhum acesso registrado nos últimos 30 dias.
                    </div>

                  ) : acessos && (

                    <ul>
                      {acessos.map((evento, indice) => (
                        <LinhaAcesso key={`${evento.quando}-${indice}`} evento={evento} />
                      ))}
                    </ul>

                  )}

                </div>

              )}

              {aba === "usuarios" && (

                <div
                  className="
                    rounded-3xl
                    border border-[var(--border-token)]
                    bg-[var(--surface)]
                    shadow-xl
                    overflow-hidden
                  "
                >

                  <div className="px-6 py-4 border-b border-[var(--border-token)] flex items-start justify-between gap-3">

                    <div>
                      <h3 className="text-base font-semibold text-[var(--text)]">
                        {resumoUsuarios.total} usuário{resumoUsuarios.total === 1 ? "" : "s"} cadastrado{resumoUsuarios.total === 1 ? "" : "s"}
                      </h3>
                      <p className="mt-1 text-xs text-[var(--text-faint)]">
                        {resumoUsuarios.senhas} por senha -- {resumoUsuarios.digitais} por digital{resumoUsuarios.cartoes ? ` -- ${resumoUsuarios.cartoes} por cartão` : ""}. Cadastrar uma nova digital/senha só é possível no teclado/leitor físico da fechadura.
                      </p>
                    </div>

                    {credenciaisAdmin.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setMostrarAdmin((v) => !v)}
                        className="shrink-0 inline-flex items-center gap-1.5 text-xs text-[var(--text-faint)] hover:text-[var(--text-muted)]"
                      >
                        {mostrarAdmin ? <EyeOff size={13} /> : <Eye size={13} />}
                        {mostrarAdmin ? "Ocultar do admin" : "Ver do admin"}
                      </button>
                    )}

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

                  ) : credenciaisVisiveis.length === 0 ? (

                    <div className="px-6 py-10 text-center text-sm text-[var(--text-subtle)]">
                      Nenhum usuário cadastrado ainda.
                    </div>

                  ) : (

                    <ul>
                      {credenciaisVisiveis.map((credencial) => (
                        <LinhaCredencial
                          key={`${credencial.tipo}-${credencial.userId}-${credencial.unlockSn}`}
                          credencial={credencial}
                          podeControlar={podeControlar}
                          onExcluir={() => setCredencialParaExcluir(credencial)}
                          onAlternarAdmin={() => alternarAdmin(credencial)}
                          onBloquear={() => bloquearCredencial(credencial)}
                          onLiberar={() => setCredencialParaLiberar(credencial)}
                        />
                      ))}
                    </ul>

                  )}

                </div>

              )}

            </>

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

          <LiberarCredencialFechaduraModal
            isOpen={!!credencialParaLiberar}
            credencial={credencialParaLiberar}
            onClose={() => setCredencialParaLiberar(null)}
            onConfirmar={liberarCredencial}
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

function LinhaCredencial({ credencial, podeControlar, onExcluir, onAlternarAdmin, onBloquear, onLiberar }) {

  const info = TIPO_INFO[credencial.tipo] || { label: credencial.tipo, icon: <KeyRound size={18} /> };

  return (
    <li className="flex items-center gap-4 px-6 py-4 border-b border-[var(--border-token)] last:border-b-0">

      <div className={`shrink-0 ${credencial.bloqueado ? "text-[var(--text-faint)]" : "text-emerald-400"}`}>
        {info.icon}
      </div>

      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-[var(--text)] flex items-center gap-2">
          {credencial.nome || `${info.label} sem nome`}
          {credencial.ehAdmin && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 text-emerald-400 px-2 py-0.5 text-[10px] font-semibold">
              Admin
            </span>
          )}
          {credencial.bloqueado && (
            <span className="inline-flex items-center gap-1 rounded-full bg-red-500/15 text-red-400 px-2 py-0.5 text-[10px] font-semibold">
              Bloqueado
            </span>
          )}
          {!credencial.gerenciavel && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[var(--text-faint)]/15 text-[var(--text-faint)] px-2 py-0.5 text-[10px] font-semibold">
              Somente leitura
            </span>
          )}
        </p>
        <p className="text-xs text-[var(--text-faint)]">
          {info.label}
          {!credencial.gerenciavel && " -- cadastrada direto no leitor, não aparece como usuário da Tuya pra ser excluída por aqui"}
        </p>
      </div>

      {podeControlar && credencial.gerenciavel && (
        <>
          {credencial.bloqueado ? (
            <button
              type="button"
              onClick={onLiberar}
              className="shrink-0 p-2 rounded-xl text-amber-400 hover:bg-amber-500/10"
              title="Liberar acesso"
            >
              <ShieldCheck size={17} />
            </button>
          ) : (
            <button
              type="button"
              onClick={onBloquear}
              className="shrink-0 p-2 rounded-xl text-[var(--text-faint)] hover:bg-[var(--surface-2)] hover:text-[var(--text-muted)]"
              title="Bloquear acesso"
            >
              <ShieldX size={17} />
            </button>
          )}

          <button
            type="button"
            onClick={onAlternarAdmin}
            className="shrink-0 p-2 rounded-xl text-[var(--text-faint)] hover:bg-[var(--surface-2)] hover:text-[var(--text-muted)]"
            title={credencial.ehAdmin ? "Desmarcar como admin" : "Marcar como minha credencial (admin)"}
          >
            {credencial.ehAdmin ? <Eye size={16} /> : <EyeOff size={16} />}
          </button>

          <button
            type="button"
            onClick={onExcluir}
            className="shrink-0 p-2 rounded-xl text-red-400 hover:bg-red-500/10"
            title="Excluir"
          >
            <Trash2 size={17} />
          </button>
        </>
      )}

    </li>
  );

}

const METODO_INFO = {
  unlock_fingerprint: { label: "Digital", icon: <Fingerprint size={16} />, cor: "text-emerald-400" },
  unlock_password: { label: "Senha", icon: <KeyRound size={16} />, cor: "text-emerald-400" },
  unlock_card: { label: "Cartão", icon: <CreditCard size={16} />, cor: "text-emerald-400" },
  unlock_app: { label: "App Tuya", icon: <Smartphone size={16} />, cor: "text-emerald-400" },
  unlock_temporary: { label: "Senha temporária", icon: <KeyRound size={16} />, cor: "text-emerald-400" },
  unlock_dynamic: { label: "Senha dinâmica", icon: <KeyRound size={16} />, cor: "text-emerald-400" },
};

const ALARME_LABEL = {
  wrong_password: "Senha incorreta",
  wrong_finger: "Digital incorreta",
  hijack: "Coação",
};

function LinhaAcesso({ evento }) {

  const quando = evento.quando
    ? new Date(evento.quando).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })
    : "--";

  if (evento.tipo === "alarme") {
    return (
      <li className="flex items-center gap-4 px-6 py-4 border-b border-[var(--border-token)] last:border-b-0">
        <div className="text-red-400 shrink-0">
          <ShieldAlert size={18} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-[var(--text)]">
            Alarme -- {ALARME_LABEL[evento.valor] || evento.valor || evento.metodo}
          </p>
          <p className="text-xs text-[var(--text-faint)]">{quando}</p>
        </div>
      </li>
    );
  }

  const info = METODO_INFO[evento.metodo] || { label: evento.metodo || "Desconhecido", icon: <HelpCircle size={16} />, cor: "text-[var(--text-faint)]" };

  return (
    <li className="flex items-center gap-4 px-6 py-4 border-b border-[var(--border-token)] last:border-b-0">
      <div className={`shrink-0 ${info.cor}`}>
        {info.icon}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-[var(--text)]">
          {evento.nome || info.label}
        </p>
        <p className="text-xs text-[var(--text-faint)]">
          {info.label} -- {quando}
        </p>
      </div>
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
