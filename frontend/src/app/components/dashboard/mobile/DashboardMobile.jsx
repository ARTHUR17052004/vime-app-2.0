"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BedDouble,
  Bell,
  Building2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  ClipboardPlus,
  DollarSign,
  DoorOpen,
  FileText,
  House,
  LayoutDashboard,
  ShieldCheck,
  TriangleAlert,
  UserPlus,
  Users,
} from "lucide-react";

import { useNotificacoes } from "../../../../hooks/useNotificacoes";
import { useClima } from "../../../../hooks/useClima";
import { usePermissoes } from "../../../../hooks/usePermissao";
import { formatCurrency } from "@/utils/formatCurrency";

// Home do celular -- saudação, ações rápidas, indicadores, ocupação
// (com detalhe por residência) e notificações. "Acesso rápido" foi
// removido de propósito (17/11/2026) -- abrir qualquer ferramenta já
// é feito pelo botão "Mais" da barra inferior, não precisa duplicar
// aqui. O desktop continua usando o dashboard de sempre (ver app/page.js).

const cartao = `
  rounded-2xl
  border
  border-[var(--border-token)]
  bg-[var(--surface)]
  backdrop-blur-xl
`;

// "ARTHUR " no cadastro vira "Arthur" na saudação.
function nomeProprio(nome) {
  return (nome || "").toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
}

function saudacao() {
  const hora = new Date().getHours();
  if (hora < 12) return "Bom dia";
  if (hora < 18) return "Boa tarde";
  return "Boa noite";
}

function dataExtensa() {
  return new Date().toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function formatarTempo(data) {
  const minutos = Math.floor((Date.now() - new Date(data).getTime()) / 60000);

  if (minutos < 1) return "agora mesmo";
  if (minutos < 60) return `há ${minutos} min`;

  const horas = Math.floor(minutos / 60);
  if (horas < 24) return `há ${horas} h`;

  return `há ${Math.floor(horas / 24)} d`;
}

// Ícone e cor do ponto seguem o assunto da notificação, não só a origem.
function aparenciaNotificacao(n) {

  const texto = `${n.titulo} ${n.mensagem}`.toLowerCase();
  const link = n.link || "";

  let Icone = Bell;
  if (link.startsWith("/kitnets")) Icone = House;
  else if (link.startsWith("/contratos")) Icone = FileText;
  else if (link.startsWith("/solicitacoes") || link.startsWith("/vistorias")) Icone = ClipboardList;
  else if (n.origem === "ASAAS" || link.startsWith("/financeiro")) Icone = DollarSign;

  let ponto = "bg-[var(--text-faint)]";
  if (/vazia|vencido|atrasad|inadimpl/.test(texto)) ponto = "bg-red-500";
  else if (/vence|vencimento|pr[óo]xim/.test(texto)) ponto = "bg-amber-400";
  else if (n.origem === "ASAAS" || /confirmad|pago|recebid/.test(texto)) ponto = "bg-emerald-400";

  return { Icone, ponto };

}

function percentualOcupacao(ocupacao) {
  if (typeof ocupacao === "number") return ocupacao;
  return ocupacao?.percentual ?? 0;
}

function percentualRecebido(financeiro) {

  const recebido = financeiro?.recebido ?? 0;
  const total = recebido + (financeiro?.pendente ?? 0) + (financeiro?.atrasado ?? 0);

  if (total <= 0) return null;

  return Math.round((recebido / total) * 100);

}

export default function DashboardMobile({
  dados,
  primeiroNome,
  // Mesmas permissões do Dashboard desktop (Administração > Permissões) --
  // app e site têm que mostrar exatamente os mesmos dados, só o layout
  // muda. Ações rápidas e Acesso rápido usam a permissão do módulo de
  // destino (ver `pode(...)` abaixo), igual ao Sidebar.jsx no desktop.
  podeIndicadores = true,
  podeFinanceiro = true,
  podeOcupacao = true,
  podeAlertas = true,
}) {

  const router = useRouter();
  const clima = useClima();
  const { naoLidas, marcarComoLida } = useNotificacoes();
  const { pode } = usePermissoes();

  // Calculado só depois de montado (mesmo motivo do DashboardHeader
  // desktop): "new Date()" direto no corpo do componente roda uma vez no
  // servidor e outra no navegador, em momentos diferentes -- dá erro de
  // hidratação toda vez que calha de bater num horário/dia diferente.
  const [saudacaoAtual, setSaudacaoAtual] = useState("Olá");
  const [dataAtual, setDataAtual] = useState("");

  useEffect(() => {
    setSaudacaoAtual(saudacao());
    setDataAtual(dataExtensa());
  }, []);

  // Só uma residência aberta por vez (igual um acordeão) -- clicar na
  // mesma de novo fecha.
  const [residenciaAberta, setResidenciaAberta] = useState(null);

  const percentual = percentualOcupacao(dados?.ocupacao);
  const ocupadas = dados?.ocupacao?.ocupadas ?? 0;
  const vazias = dados?.ocupacao?.vazias ?? 0;
  const porResidencia = dados?.ocupacao?.porResidencia ?? [];
  const recebido = percentualRecebido(dados?.financeiro);

  // Cada atalho só aparece se o usuário tiver a permissão da página de
  // destino -- do contrário o Zelador (por exemplo) via botões para telas
  // que o sistema barra assim que ele toca (ver Sidebar.jsx/menuConfig.js,
  // que já faz o mesmo no desktop).
  const acoesRapidas = [
    pode("inquilinos.criar") && { titulo: "Novo Inquilino", icone: UserPlus, href: "/inquilinos" },
    pode("unidades.criar") && { titulo: "Nova Unidade", icone: Building2, href: "/unidades" },
    pode("financeiro.editar") && { titulo: "Lançar Recebimento", icone: DollarSign, href: "/financeiro" },
    pode("solicitacoes.criar") && { titulo: "Nova Solicitação", icone: ClipboardPlus, href: "/solicitacoes" },
    pode("vistorias.criar") && { titulo: "Nova Vistoria", icone: ShieldCheck, href: "/vistorias" },
  ].filter(Boolean);

  // Locadores sempre vai ser 1 ou 2 -- número fixo, sem utilidade num
  // card de indicador. No lugar, mostra o que muda todo dia: quantas
  // receitas estão "Atrasada" agora (mesma definição que o BY e o
  // Financeiro já usam -- ver insightsService.js cobrancas_vencidas).
  const vencidas = dados?.financeiro?.atrasadoQtd ?? 0;

  // Mesmo link que o BY manda nos cards equivalentes (ver
  // insightsService.js) -- clicar aqui tem que levar pro mesmo lugar
  // filtrado que clicar no card do BY leva.
  const indicadores = [
    // Mesma aparência dos outros 4 (ícone+número+sub), só em amarelo --
    // é um alerta ("tem kitnet parada"), não um cadastro. Leva direto
    // pra Kitnets já filtrado em "Disponível" (mesmo nome "Vazia" usado
    // lá dentro). Pedido do usuário em 01/12/2026.
    pode("kitnets.visualizar") && { titulo: "Vazias", valor: vazias, sub: "Kitnets", icone: DoorOpen, cor: "text-amber-400 bg-amber-500/15", href: "/kitnets?status=DISPONIVEL" },
    podeIndicadores && { titulo: "Grupo Residencial", valor: dados?.unidades ?? 0, sub: "Cadastradas", icone: Building2, cor: "text-emerald-400 bg-emerald-500/15", href: "/unidades" },
    podeIndicadores && { titulo: "Inquilinos", valor: dados?.inquilinos ?? 0, sub: "Ativos", icone: Users, cor: "text-sky-400 bg-sky-500/15", href: "/inquilinos" },
    podeFinanceiro && { titulo: "Vencimentos", valor: vencidas, sub: "Em atraso", icone: TriangleAlert, cor: "text-red-400 bg-red-500/15", href: "/financeiro?aba=receitas&status=ATRASADA" },
    podeFinanceiro && { titulo: "Recebido", valor: recebido === null ? "—" : `${recebido}%`, sub: "Do lançado", icone: DollarSign, cor: "text-emerald-400 bg-emerald-500/15", href: "/financeiro?aba=receitas&status=PAGA" },
  ].filter(Boolean);

  const alertas = (dados?.alertas || []).slice(0, 3);
  const recentes = naoLidas.slice(0, 5);

  return (
    <div className="space-y-4">

      {/* SAUDAÇÃO */}

      <section
        className="
          relative
          overflow-hidden
          rounded-3xl
          border
          border-emerald-500/20
          p-5
        "
        style={{
          backgroundImage:
            "linear-gradient(100deg, rgba(6,40,28,.96) 0%, rgba(6,40,28,.86) 55%, rgba(6,40,28,.45) 100%), url('/images/background.jpg')",
          backgroundSize: "cover",
          backgroundPosition: "center",
        }}
      >

        {/* flex (não absolute) -- com nome comprido ou fonte maior
            (acessibilidade do sistema), o clima nunca fica em cima do
            texto, só empurra ele; antes o clima ficava centralizado por
            cima do bloco de texto, podia encavalar em tela estreita. */}
        <div className="flex items-start justify-between gap-3">

          <div className="min-w-0">

            <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-200/80">
              {dataAtual}
            </p>

            <h1 className="mt-2 text-[26px] leading-tight font-extrabold text-white break-words">
              {saudacaoAtual}, {nomeProprio(primeiroNome)}! <span aria-hidden="true">👋</span>
            </h1>

            <p className="mt-2 text-[13px] leading-snug text-emerald-50/80">
              Aqui está o resumo da sua gestão hoje.
            </p>

          </div>

          {clima && (
            <div
              className="
                shrink-0

                rounded-2xl
                border
                border-white/15
                bg-black/25
                backdrop-blur-md

                px-3.5
                py-2.5

                text-center
              "
            >
              <p className="text-xl font-bold text-white leading-none">
                {clima.temperatura}°C
              </p>
              <p className="mt-1 text-[10px] text-white/70">{clima.local}</p>
            </div>
          )}

        </div>

      </section>

      {/* AÇÕES RÁPIDAS */}

      {acoesRapidas.length > 0 && (
      <section className="grid grid-cols-4 gap-2">
        {acoesRapidas.map(({ titulo, icone: Icone, href }) => (
          <Link
            key={titulo}
            href={href}
            className={`
              ${cartao}
              flex
              flex-col
              items-center
              justify-center
              gap-2
              px-1
              py-3.5
              min-h-[92px]
              text-center
              active:scale-95
              transition
            `}
          >
            <Icone size={24} className="text-emerald-400" />
            <span className="text-[11px] font-medium leading-tight text-[var(--text)]">
              {titulo}
            </span>
          </Link>
        ))}
      </section>
      )}

      {/* INDICADORES */}

      {indicadores.length > 0 && (
      <section className="grid grid-cols-4 gap-2">
        {indicadores.map(({ titulo, valor, sub, icone: Icone, cor, href }) => (
          <Link
            key={titulo}
            href={href}
            className={`${cartao} block p-2.5 active:scale-95 transition`}
          >
            <div className={`w-8 h-8 rounded-full flex items-center justify-center ${cor}`}>
              <Icone size={15} />
            </div>
            <p className="mt-2 text-[11px] text-[var(--text-muted)] truncate">{titulo}</p>
            <p className="text-[22px] leading-none font-extrabold text-[var(--text)] tabular-nums">
              {valor}
            </p>
            <p className="mt-1 text-[10px] text-[var(--text-faint)] truncate">{sub}</p>
          </Link>
        ))}
      </section>
      )}

      {/* OCUPAÇÃO */}

      {podeOcupacao && (
      <section className={`${cartao} p-4`}>

        <div className="flex items-center gap-2">
          <LayoutDashboard size={16} className="text-emerald-400" />
          <h2 className="text-[15px] font-bold text-[var(--text)]">
            Ocupação das residências
          </h2>
        </div>

        <div className="mt-3 flex items-center gap-4">

          <div className="flex-1 min-w-0">

            <div className="h-3 rounded-full bg-[var(--surface-3)] overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-400"
                style={{ width: `${Math.min(100, Math.max(0, percentual))}%` }}
              />
            </div>

            <div className="mt-3 flex items-center gap-4 text-[12px] text-[var(--text-muted)]">
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
                <b className="text-[var(--text)]">{ocupadas}</b> Ocupadas
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                <b className="text-[var(--text)]">{vazias}</b> Vazias
              </span>
            </div>

          </div>

          <div className="shrink-0 text-center">
            <p className="text-[30px] leading-none font-extrabold text-emerald-400 tabular-nums">
              {percentual}%
            </p>
            <p className="mt-1 text-[10px] text-[var(--text-subtle)]">
              Taxa de ocupação
            </p>
          </div>

        </div>

        {porResidencia.length > 0 && (
          <div className="mt-4 pt-3 border-t border-[var(--border-token)] -mx-1">
            {porResidencia.map((residencia) => {

              const aberta = residenciaAberta === residencia.id;

              return (
                <div key={residencia.id}>

                  <button
                    type="button"
                    onClick={() => setResidenciaAberta(aberta ? null : residencia.id)}
                    className="w-full flex items-center gap-3 px-1 py-2.5 text-left"
                  >
                    <span className="w-8 h-8 shrink-0 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-400">
                      <Building2 size={16} />
                    </span>

                    <span className="flex-1 min-w-0">
                      <span className="block text-[13px] font-bold text-[var(--text)]">
                        {residencia.nome}
                      </span>
                      <span className="block text-[11px] text-[var(--text-faint)]">
                        {residencia.totalKitnets} kitnets
                      </span>
                    </span>

                    {/* Resumo compacto (ocupadas/vagas/em atraso) já na
                        linha fechada -- antes só dava pra ver esses 3
                        números clicando pra abrir. Pedido do usuário em
                        01/12/2026. */}
                    <span className="shrink-0 flex items-center gap-2 text-[11px] font-bold tabular-nums">
                      <span className="flex items-center gap-1 text-emerald-400" title="Ocupadas">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                        {residencia.ocupadas}
                      </span>
                      <span className="flex items-center gap-1 text-amber-400" title="Vagas">
                        <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                        {residencia.vagas}
                      </span>
                      <span className="flex items-center gap-1 text-red-400" title="Em atraso">
                        <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
                        {residencia.emAtraso}
                      </span>
                    </span>

                    <ChevronDown
                      size={18}
                      className={`shrink-0 text-[var(--text-subtle)] transition-transform ${aberta ? "rotate-180" : ""}`}
                    />
                  </button>

                  {aberta && (
                    <div className="px-1 pb-3">

                      <div className="grid grid-cols-3 gap-2">

                        <StatResidencia
                          icone={BedDouble}
                          cor="text-emerald-400 bg-emerald-500/10"
                          valor={residencia.ocupadas}
                          rotulo="Ocupadas"
                        />

                        <StatResidencia
                          icone={DoorOpen}
                          cor="text-amber-400 bg-amber-500/10"
                          valor={residencia.vagas}
                          rotulo="Vagas"
                        />

                        <StatResidencia
                          icone={TriangleAlert}
                          cor="text-red-400 bg-red-500/10"
                          valor={residencia.emAtraso}
                          rotulo="Em atraso"
                        />

                      </div>

                      <div className="mt-3 flex items-center gap-3">

                        <div className="flex-1 h-2 rounded-full bg-[var(--surface-3)] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-emerald-400"
                            style={{ width: `${Math.min(100, Math.max(0, residencia.percentual))}%` }}
                          />
                        </div>

                        <span className="shrink-0 text-[11px] font-semibold text-[var(--text-muted)]">
                          {residencia.percentual}%
                        </span>

                      </div>

                      <p className="mt-1.5 text-[10px] text-[var(--text-faint)]">
                        Ocupação da residência
                      </p>

                      {/* Todo mundo que mora ali, não só quem tem
                          problema -- os 3 cards acima só dão o número,
                          não diziam qual kitnet/inquilino é qual. Pedido
                          do usuário em 01/12/2026. */}
                      {residencia.moradores?.length > 0 && (
                        <div className="mt-3 pt-3 border-t border-[var(--border-token)] space-y-2">
                          {residencia.moradores.map((m) => (
                            <div key={m.kitnetId} className="flex items-center justify-between gap-2">
                              <span className={`min-w-0 flex-1 text-[12px] truncate ${m.status === "DISPONIVEL" ? "text-[var(--text-faint)]" : "text-[var(--text)]"}`}>
                                <b>{m.kitnetNome}</b>
                                {m.status === "DISPONIVEL" ? " · Disponível" : m.inquilinoNome ? ` · ${m.inquilinoNome}` : ""}
                              </span>
                              {m.valor != null && (
                                <span className="shrink-0 text-[11px] text-[var(--text-faint)] tabular-nums">
                                  {formatCurrency(m.valor)}
                                </span>
                              )}
                              {/* Vazia (Disponível) não tem situação de
                                  cobrança nenhuma -- sem selo. Pedido do
                                  usuário em 01/12/2026. */}
                              {m.status !== "DISPONIVEL" && (
                                <span
                                  className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                    m.status === "ATRASADA"
                                      ? "text-red-400 bg-red-500/10"
                                      : m.status === "PENDENTE"
                                      ? "text-amber-400 bg-amber-500/10"
                                      : "text-emerald-400 bg-emerald-500/10"
                                  }`}
                                >
                                  {m.status === "ATRASADA" ? "Atrasada" : m.status === "PENDENTE" ? "Em aberto" : "Em dia"}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                    </div>
                  )}

                </div>
              );

            })}
          </div>
        )}

      </section>
      )}

      {/* AVISOS (só aparece se houver) */}

      {podeAlertas && alertas.length > 0 && (
        <section className={`${cartao} p-4`}>

          <div className="flex items-center gap-2">
            <TriangleAlert size={16} className="text-amber-400" />
            <h2 className="text-[15px] font-bold text-[var(--text)]">
              Avisos importantes
            </h2>
          </div>

          <ul className="mt-3 divide-y divide-[var(--border-token)]">
            {alertas.map((a) => (
              <li key={a.id}>
                <Link
                  href={a.link || "/"}
                  className="flex items-center gap-3 py-3"
                >
                  <span className="flex-1 min-w-0">
                    <span className="block text-[13px] text-[var(--text)] leading-snug">
                      {a.titulo}
                    </span>
                    {a.descricao && (
                      <span className="block mt-0.5 text-[11px] text-[var(--text-faint)] line-clamp-1">
                        {a.descricao}
                      </span>
                    )}
                  </span>
                  <ChevronRight size={16} className="shrink-0 text-[var(--text-faint)]" />
                </Link>
              </li>
            ))}
          </ul>

        </section>
      )}

      {/* NOTIFICAÇÕES RECENTES */}

      <section className={`${cartao} p-4`}>

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell size={16} className="text-emerald-400" />
            <h2 className="text-[15px] font-bold text-[var(--text)]">
              Notificações recentes
            </h2>
          </div>

          <Link
            href="/notificacoes"
            className="flex items-center gap-0.5 text-[12px] font-semibold text-emerald-400"
          >
            Ver todas
            <ChevronRight size={14} />
          </Link>
        </div>

        {recentes.length === 0 ? (
          <p className="mt-4 mb-1 text-center text-[13px] text-[var(--text-faint)]">
            Nenhuma notificação nova. Você está em dia.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-[var(--border-token)]">
            {recentes.map((n) => {

              const { Icone, ponto } = aparenciaNotificacao(n);

              return (
                <li key={n.id}>
                  <button
                    onClick={() => {
                      marcarComoLida(n.id);
                      if (n.link) router.push(n.link);
                    }}
                    className="w-full flex items-center gap-3 py-3 text-left"
                  >
                    <span className="w-9 h-9 shrink-0 rounded-full bg-[var(--surface-2)] flex items-center justify-center text-[var(--text-muted)]">
                      <Icone size={16} />
                    </span>

                    <span className="flex-1 min-w-0">
                      <span className="block text-[13px] leading-snug text-[var(--text)] line-clamp-2">
                        {n.mensagem}
                      </span>
                      <span className="block mt-0.5 text-[11px] text-[var(--text-faint)]">
                        {formatarTempo(n.createdAt)}
                      </span>
                    </span>

                    <span className={`w-2.5 h-2.5 shrink-0 rounded-full ${ponto}`} />
                  </button>
                </li>
              );

            })}
          </ul>
        )}

      </section>

    </div>
  );
}

function StatResidencia({ icone: Icone, cor, valor, rotulo }) {
  return (
    <div className="rounded-xl border border-[var(--border-token)] bg-[var(--surface-2)] py-2.5 text-center">
      <div className={`mx-auto w-7 h-7 rounded-full flex items-center justify-center ${cor}`}>
        <Icone size={14} />
      </div>
      <p className="mt-1.5 text-[16px] leading-none font-extrabold text-[var(--text)] tabular-nums">
        {valor}
      </p>
      <p className="mt-1 text-[10px] text-[var(--text-faint)]">
        {rotulo}
      </p>
    </div>
  );
}
