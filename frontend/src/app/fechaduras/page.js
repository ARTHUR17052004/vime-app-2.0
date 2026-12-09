"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import {
  Lock,
  KeyRound,
  ArrowLeft,
  Search,
  SlidersHorizontal,
  BatteryMedium,
  ChevronRight,
  WifiOff,
} from "lucide-react";

import MainLayout from "../components/layout/MainLayout";
import Page from "../components/ui/Page";
import PageContainer from "../components/ui/PageContainer";
import SemPermissao from "../components/ui/SemPermissao";
import SearchInput from "../components/common/SearchInput";
import ResidenciaFiltro from "../components/common/ResidenciaFiltro";

import { FechaduraService } from "../../services/fechaduras.service";
import { usePermissao } from "../../hooks/usePermissao";

// Bateria igual ou abaixo disso conta como "baixa" nos cards/badges --
// não tem esse valor exato documentado pela Tuya, usamos o mesmo
// limiar de "precisa trocar logo" que os manuais de fechadura costumam
// recomendar.
const LIMIAR_BATERIA_BAIXA = 20;

// Tela "área de fechaduras" pedida pelo usuário em 09/12/2026 (layout
// exato passado por ele, mobile e desktop com o mesmo conteúdo --
// regra padrão do sistema). Só lista kitnets que JÁ TÊM fechadura
// conectada (inventário de aparelhos, não de kitnets -- ver comentário
// em fechaduraController.listarRede).
export default function FechadurasPage() {

  const router = useRouter();

  const podeVisualizar = usePermissao("fechaduras.visualizar");

  const [kitnets, setKitnets] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");

  const [aba, setAba] = useState("fechaduras");
  const [search, setSearch] = useState("");
  const [filtrosAbertos, setFiltrosAbertos] = useState(false);
  const [residenciaSelecionada, setResidenciaSelecionada] = useState("");
  const [statusFiltro, setStatusFiltro] = useState("");

  const carregar = useCallback(async () => {

    try {

      setErro("");
      const resposta = await FechaduraService.listarRede();
      setKitnets(resposta.data || []);

    } catch (err) {

      setErro(err.message || "Erro ao carregar as fechaduras.");

    } finally {

      setCarregando(false);

    }

  }, []);

  useEffect(() => {

    // eslint-disable-next-line react-hooks/set-state-in-effect
    carregar();

  }, [carregar]);

  if (!podeVisualizar) {
    return <SemPermissao />;
  }

  const resumo = kitnets.reduce(
    (acc, k) => {
      acc.total++;
      if (k.online) acc.online++;
      else acc.offline++;
      if (k.bateriaPercentual !== null && k.bateriaPercentual !== undefined && k.bateriaPercentual <= LIMIAR_BATERIA_BAIXA) {
        acc.bateriaBaixa++;
      }
      return acc;
    },
    { total: 0, online: 0, offline: 0, bateriaBaixa: 0 }
  );

  const kitnetsFiltradas = kitnets.filter((k) => {

    if (residenciaSelecionada && k.unidadeId !== residenciaSelecionada) return false;

    if (statusFiltro === "ONLINE" && !k.online) return false;
    if (statusFiltro === "OFFLINE" && k.online) return false;
    if (statusFiltro === "BATERIA_BAIXA" && !(k.bateriaPercentual !== null && k.bateriaPercentual !== undefined && k.bateriaPercentual <= LIMIAR_BATERIA_BAIXA)) return false;

    if (search) {
      const termo = search.toLowerCase();
      const texto = `${k.nome || ""} ${k.numero || ""} ${k.unidadeNome || ""} ${k.inquilinoNome || ""}`.toLowerCase();
      if (!texto.includes(termo)) return false;
    }

    return true;

  });

  return (

    <MainLayout>

      <Page>

        <PageContainer>

          <div
            className="
              flex items-center gap-4
              rounded-3xl
              border border-[var(--border-token)]
              bg-[var(--surface)]
              px-5 py-5 sm:px-7 sm:py-6
              mb-6
            "
          >

            <button
              type="button"
              onClick={() => router.back()}
              className="shrink-0 p-2.5 rounded-xl border border-[var(--border-token)] text-[var(--text-muted)] hover:bg-[var(--surface-2)]"
            >
              <ArrowLeft size={20} />
            </button>

            <div className="w-11 h-11 sm:w-12 sm:h-12 shrink-0 rounded-2xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
              <Lock size={22} />
            </div>

            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-black text-[var(--text)] truncate">
                Fechaduras Digitais
              </h1>
              <p className="text-sm text-[var(--text-subtle)] truncate">
                Gerencie, monitore e controle o acesso das suas unidades.
              </p>
            </div>

          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 md:gap-4 mb-6">

            <CardResumo icon={<Lock size={20} />} cor="emerald" valor={resumo.total} label="Total" />
            <CardResumo icon={<Lock size={20} />} cor="emerald" valor={resumo.online} label="Online" />
            <CardResumo icon={<Lock size={20} />} cor="red" valor={resumo.offline} label="Offline" />
            <CardResumo icon={<KeyRound size={20} />} cor="amber" valor={resumo.bateriaBaixa} label="Baterias baixas" />

          </div>

          <div
            className="
              flex flex-wrap gap-2
              rounded-2xl
              border border-[var(--border-token)]
              bg-[var(--surface)]
              p-1.5
              mb-6
            "
          >

            {[
              { id: "fechaduras", label: "Fechaduras" },
              { id: "acessos", label: "Acessos" },
              { id: "usuarios", label: "Usuários" },
              { id: "automacao", label: "Automação" },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setAba(item.id)}
                className={`
                  flex-1
                  min-w-[7rem]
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
                {item.label}
              </button>
            ))}

          </div>

          {aba === "fechaduras" ? (

            <>

              <div className="flex gap-3 mb-4">

                <div className="relative flex-1">
                  <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--text-faint)]" />
                  <SearchInput
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar fechadura..."
                    className="pl-11"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setFiltrosAbertos((v) => !v)}
                  className={`
                    shrink-0 p-3 rounded-xl border
                    ${filtrosAbertos
                      ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                      : "border-[var(--border-token)] text-[var(--text-muted)] hover:bg-[var(--surface-2)]"}
                  `}
                >
                  <SlidersHorizontal size={18} />
                </button>

              </div>

              {filtrosAbertos && (

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-2xl border border-[var(--border-token)] bg-[var(--surface)] p-5 mb-4">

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
                      <option value="ONLINE" className="bg-[#1b2430]">Online</option>
                      <option value="OFFLINE" className="bg-[#1b2430]">Offline</option>
                      <option value="BATERIA_BAIXA" className="bg-[#1b2430]">Bateria baixa</option>
                    </select>
                  </div>

                </div>

              )}

              {erro && (
                <div className="mb-4 rounded-2xl border border-red-500/30 bg-red-500/10 px-5 py-4 text-sm text-red-400">
                  {erro}
                </div>
              )}

              <div className="rounded-3xl border border-[var(--border-token)] bg-[var(--surface)] overflow-hidden">

                {carregando && kitnets.length === 0 ? (

                  <div className="px-6 py-16 text-center text-sm text-[var(--text-subtle)]">
                    Carregando...
                  </div>

                ) : kitnetsFiltradas.length === 0 ? (

                  <div className="px-6 py-16 text-center text-sm text-[var(--text-faint)]">
                    {kitnets.length === 0
                      ? "Nenhuma fechadura conectada ainda. Preencha o Device ID da Tuya na edição de uma kitnet pra ela aparecer aqui."
                      : "Nenhuma fechadura encontrada com esses filtros."}
                  </div>

                ) : (

                  <ul>
                    {kitnetsFiltradas.map((kitnet) => (
                      <LinhaFechadura
                        key={kitnet.id}
                        kitnet={kitnet}
                        onClick={() => router.push(`/kitnets/${kitnet.id}/fechadura`)}
                      />
                    ))}
                  </ul>

                )}

              </div>

            </>

          ) : (

            <div className="rounded-3xl border border-[var(--border-token)] bg-[var(--surface)] px-6 py-16 text-center">
              <p className="text-base font-semibold text-[var(--text)]">
                {aba === "acessos" && "Histórico de acessos"}
                {aba === "usuarios" && "Usuários cadastrados"}
                {aba === "automacao" && "Automação"}
              </p>
              <p className="mt-2 text-sm text-[var(--text-subtle)]">
                Em construção -- por enquanto, gerencie as digitais/senhas de cada fechadura pela tela da kitnet dela.
              </p>
            </div>

          )}

        </PageContainer>

      </Page>

    </MainLayout>

  );
}

const CORES_CARD = {
  emerald: { fundo: "bg-emerald-500/15", texto: "text-emerald-400" },
  red: { fundo: "bg-red-500/15", texto: "text-red-400" },
  amber: { fundo: "bg-amber-500/15", texto: "text-amber-400" },
};

function CardResumo({ icon, cor, valor, label }) {

  const cores = CORES_CARD[cor];

  return (
    <div className="rounded-2xl border border-[var(--border-token)] bg-[var(--surface)] p-4 md:p-5">

      <div className={`w-10 h-10 rounded-xl flex items-center justify-center mb-3 ${cores.fundo} ${cores.texto}`}>
        {icon}
      </div>

      <p className="text-2xl md:text-3xl font-black text-[var(--text)]">
        {valor}
      </p>

      <p className="text-sm text-[var(--text-subtle)]">
        {label}
      </p>

    </div>
  );
}

function LinhaFechadura({ kitnet, onClick }) {

  const bateriaBaixa =
    kitnet.bateriaPercentual !== null &&
    kitnet.bateriaPercentual !== undefined &&
    kitnet.bateriaPercentual <= LIMIAR_BATERIA_BAIXA;

  return (

    <li className="border-b border-[var(--border-token)] last:border-b-0">

      <button
        type="button"
        onClick={onClick}
        className="w-full flex items-center gap-4 px-5 py-4 text-left hover:bg-[var(--surface-2)] transition"
      >

        <div
          className={`
            w-11 h-11 shrink-0 rounded-xl flex items-center justify-center
            ${kitnet.online ? "bg-emerald-500/15 text-emerald-400" : "bg-[var(--text-faint)]/10 text-[var(--text-faint)]"}
          `}
        >
          <Lock size={19} />
        </div>

        <div className="min-w-0 flex-1">
          <p className="font-semibold text-[var(--text)] truncate">
            {kitnet.unidadeNome} -- {kitnet.nome}
          </p>
          <p className="text-sm text-[var(--text-subtle)] truncate">
            {kitnet.inquilinoNome || "Sem inquilino"}
          </p>
        </div>

        <span
          className={`
            hidden sm:inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold shrink-0
            ${kitnet.online ? "bg-emerald-500/10 text-emerald-400" : "bg-red-500/10 text-red-400"}
          `}
        >
          <span className={`w-1.5 h-1.5 rounded-full ${kitnet.online ? "bg-emerald-400" : "bg-red-400"}`} />
          {kitnet.online ? "Online" : "Offline"}
        </span>

        <div className="flex flex-col items-end gap-1 shrink-0">

          {kitnet.bateriaPercentual !== null && kitnet.bateriaPercentual !== undefined ? (
            <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${bateriaBaixa ? "text-amber-400" : "text-[var(--text-muted)]"}`}>
              <BatteryMedium size={15} />
              {kitnet.bateriaPercentual}%
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-faint)]">
              <WifiOff size={13} />
              --
            </span>
          )}

          {bateriaBaixa && (
            <span className="rounded-full bg-amber-500/10 text-amber-400 px-2 py-0.5 text-[10px] font-semibold">
              Bateria baixa
            </span>
          )}

        </div>

        <ChevronRight size={18} className="shrink-0 text-[var(--text-faint)]" />

      </button>

    </li>

  );

}
