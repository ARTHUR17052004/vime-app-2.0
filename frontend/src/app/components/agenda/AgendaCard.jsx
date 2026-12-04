"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  FileClock,
  Clock,
  AlertTriangle,
  ShieldCheck,
  StickyNote,
  PartyPopper,
  Trash2,
  Pencil,
} from "lucide-react";

import Button from "../ui/Button";
import { AgendaService } from "../../../services/agenda.service";
import { usePermissao } from "../../../hooks/usePermissao";

const DIAS_SEMANA = ["DOM", "SEG", "TER", "QUA", "QUI", "SEX", "SÁB"];

// Cor/ícone de cada tipo de evento AUTOMÁTICO (nunca editável aqui --
// vem de Contratos/Financeiro/Vistorias). "nota" é a única coisa que
// o próprio usuário escreve na Agenda.
const TIPO_INFO = {
  feriado: { cor: "bg-pink-400", label: "Feriado", Icone: PartyPopper },
  contrato_vencendo: { cor: "bg-orange-400", label: "Contrato vencendo", Icone: FileClock },
  cobranca_a_vencer: { cor: "bg-yellow-400", label: "Cobrança a vencer", Icone: Clock },
  cobranca_atrasada: { cor: "bg-red-400", label: "Cobrança atrasada", Icone: AlertTriangle },
  vistoria: { cor: "bg-sky-400", label: "Vistoria agendada", Icone: ShieldCheck },
  nota: { cor: "bg-purple-400", label: "Anotação", Icone: StickyNote },
};

function dataISO(data) {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  const dia = String(data.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

function mesmodia(a, b) {
  return !!a && !!b && dataISO(a) === dataISO(b);
}

// Semana ISO-8601 -- mesmo número que aparece nas agendas de parede
// (pedido do usuário em 04/12/2026, mostrou foto de um calendário de
// mesa com os números de semana na lateral).
function numeroSemanaISO(data) {
  const d = new Date(Date.UTC(data.getFullYear(), data.getMonth(), data.getDate()));
  const diaSemana = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - diaSemana);
  const inicioAno = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d - inicioAno) / 86400000 + 1) / 7);
}

// Matriz de semanas do mês, com dias do mês anterior/seguinte
// preenchendo as pontas (igual qualquer calendário de parede) --
// quantidade de linhas varia (4 a 6) conforme o mês.
function construirSemanas(mesRef) {
  const ano = mesRef.getFullYear();
  const mes = mesRef.getMonth();
  const primeiro = new Date(ano, mes, 1);
  const ultimoDiaMes = new Date(ano, mes + 1, 0).getDate();

  const inicio = new Date(primeiro);
  inicio.setDate(inicio.getDate() - primeiro.getDay());

  const semanas = [];
  let cursor = new Date(inicio);

  // No máximo 6 semanas cobrem qualquer mês num calendário DOM-SÁB --
  // limite aqui só por segurança, nunca deve ser atingido antes do break.
  for (let semanaN = 0; semanaN < 6; semanaN++) {

    const semana = [];
    for (let i = 0; i < 7; i++) {
      semana.push(new Date(cursor));
      cursor.setDate(cursor.getDate() + 1);
    }
    semanas.push(semana);

    const ultimaDaSemana = semana[6];
    if (ultimaDaSemana.getMonth() !== mes || ultimaDaSemana.getDate() >= ultimoDiaMes) break;

  }

  return semanas;
}

function MiniMes({ mesRef, onEscolherDia }) {
  const semanas = construirSemanas(mesRef);
  const mes = mesRef.getMonth();

  return (
    <button
      onClick={() => onEscolherDia(new Date(mesRef.getFullYear(), mesRef.getMonth(), 1))}
      className="rounded-2xl border border-[var(--border-token)] bg-[var(--surface-2)] p-4 text-left hover:border-emerald-500/40 hover:bg-[var(--surface-3)] transition"
    >
      <p className="text-sm font-bold text-emerald-400 uppercase tracking-wide mb-3 capitalize">
        {mesRef.toLocaleDateString("pt-BR", { month: "long" })}
      </p>
      <div className="grid grid-cols-7 gap-1">
        {semanas.flat().map((dia, i) => (
          <span
            key={i}
            className={`text-[11px] text-center ${dia.getMonth() === mes ? "text-[var(--text-faint)]" : "text-transparent"}`}
          >
            {dia.getDate()}
          </span>
        ))}
      </div>
    </button>
  );
}

export default function AgendaCard() {

  const router = useRouter();
  const podeEditar = usePermissao("agenda.editar");

  const hoje = new Date();

  const [mesAtual, setMesAtual] = useState(new Date(hoje.getFullYear(), hoje.getMonth(), 1));
  const [visao, setVisao] = useState("mes");
  const [selecionado, setSelecionado] = useState(hoje);

  const [eventosMapa, setEventosMapa] = useState({});
  const [notasMapa, setNotasMapa] = useState({});
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");

  const [novoTexto, setNovoTexto] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [editandoId, setEditandoId] = useState(null);
  const [textoEdicao, setTextoEdicao] = useState("");

  const ultimoWheel = useRef(0);

  const carregar = useCallback(async (mesRef) => {

    try {

      setCarregando(true);
      setErro("");

      const inicio = new Date(mesRef.getFullYear(), mesRef.getMonth(), 1);
      const fim = new Date(mesRef.getFullYear(), mesRef.getMonth() + 1, 0);

      const [respostaEventos, respostaNotas] = await Promise.all([
        AgendaService.eventos(dataISO(inicio), dataISO(fim)),
        AgendaService.notas(dataISO(inicio), dataISO(fim)),
      ]);

      setEventosMapa(respostaEventos.data || {});

      const mapaNotas = {};
      for (const nota of respostaNotas.data || []) {
        // nota.data já vem como "AAAA-MM-DD" pronto do backend -- nunca
        // reconstruir um Date a partir disso aqui (o fuso do navegador
        // pode não bater com o do servidor e trocar o dia errado).
        const chave = nota.data;
        if (!mapaNotas[chave]) mapaNotas[chave] = [];
        mapaNotas[chave].push(nota);
      }
      setNotasMapa(mapaNotas);

    } catch (err) {

      setErro(err.message || "Não foi possível carregar a Agenda.");

    } finally {

      setCarregando(false);

    }

  }, []);

  useEffect(() => {

    // eslint-disable-next-line react-hooks/set-state-in-effect
    carregar(mesAtual);

  }, [mesAtual, carregar]);

  function navegarMes(delta) {
    setMesAtual((atual) => new Date(atual.getFullYear(), atual.getMonth() + delta, 1));
  }

  function irParaHoje() {
    setMesAtual(new Date(hoje.getFullYear(), hoje.getMonth(), 1));
    setSelecionado(hoje);
    setVisao("mes");
  }

  function escolherDia(dia) {
    if (dia.getMonth() !== mesAtual.getMonth() || dia.getFullYear() !== mesAtual.getFullYear()) {
      setMesAtual(new Date(dia.getFullYear(), dia.getMonth(), 1));
    }
    setSelecionado(dia);
    setVisao("mes");
  }

  // Scroll pra baixo minimiza (mostra o ano todo), scroll pra cima
  // maximiza de volta o mês -- pedido do usuário em 04/12/2026. O
  // botão de seta ao lado faz a mesma coisa (funciona igual no
  // celular, que não tem "scroll de mouse").
  function aoRolar(e) {
    const agora = Date.now();
    if (agora - ultimoWheel.current < 500) return;

    if (e.deltaY > 25 && visao === "mes") {
      setVisao("ano");
      ultimoWheel.current = agora;
    } else if (e.deltaY < -25 && visao === "ano") {
      setVisao("mes");
      ultimoWheel.current = agora;
    }
  }

  async function adicionarNota() {

    if (!novoTexto.trim()) return;

    try {

      setSalvando(true);

      await AgendaService.criarNota({ data: dataISO(selecionado), texto: novoTexto.trim() });

      setNovoTexto("");
      await carregar(mesAtual);

    } catch (err) {

      alert(err.message || "Erro ao adicionar anotação.");

    } finally {

      setSalvando(false);

    }

  }

  async function salvarEdicao(id) {

    if (!textoEdicao.trim()) return;

    try {

      await AgendaService.atualizarNota(id, { texto: textoEdicao.trim() });

      setEditandoId(null);
      await carregar(mesAtual);

    } catch (err) {

      alert(err.message || "Erro ao editar anotação.");

    }

  }

  async function excluirNota(id) {

    if (!confirm("Excluir esta anotação?")) return;

    try {

      await AgendaService.excluirNota(id);

      await carregar(mesAtual);

    } catch (err) {

      alert(err.message || "Erro ao excluir anotação.");

    }

  }

  const semanas = construirSemanas(mesAtual);

  const chaveSelecionada = selecionado ? dataISO(selecionado) : null;
  const eventosDoDia = (chaveSelecionada && eventosMapa[chaveSelecionada]) || [];
  const notasDoDia = (chaveSelecionada && notasMapa[chaveSelecionada]) || [];

  return (

    <div className="rounded-3xl border border-[var(--border-token)] bg-[var(--surface)] shadow-xl overflow-hidden">

      <div className="grid lg:grid-cols-[1fr_440px]">

        {/* ========= CALENDÁRIO ========= */}
        <div onWheel={aoRolar} className="p-8 border-b lg:border-b-0 lg:border-r border-[var(--border-token)]">

          <div className="flex items-center justify-between gap-3 flex-wrap mb-6">

            <div className="flex items-center gap-4">

              <div className="w-14 h-14 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
                <CalendarDays size={26} className="text-emerald-400" />
              </div>

              <div>
                <h2 className="text-3xl font-bold text-[var(--text)] capitalize">
                  {mesAtual.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}
                </h2>
                <button onClick={irParaHoje} className="text-sm text-emerald-400 hover:underline">
                  Ir para hoje
                </button>
              </div>

            </div>

            <div className="flex items-center gap-2">

              <button
                onClick={() => navegarMes(-1)}
                className="w-11 h-11 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--surface-3)] flex items-center justify-center transition"
              >
                <ChevronLeft size={20} className="text-[var(--text-muted)]" />
              </button>

              <button
                onClick={() => navegarMes(1)}
                className="w-11 h-11 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--surface-3)] flex items-center justify-center transition"
              >
                <ChevronRight size={20} className="text-[var(--text-muted)]" />
              </button>

              <button
                onClick={() => setVisao((v) => (v === "mes" ? "ano" : "mes"))}
                title={visao === "mes" ? "Ver o ano todo" : "Ver o mês"}
                className="w-11 h-11 rounded-xl bg-[var(--surface-2)] hover:bg-[var(--surface-3)] flex items-center justify-center transition"
              >
                {visao === "mes" ? (
                  <ChevronDown size={20} className="text-[var(--text-muted)]" />
                ) : (
                  <ChevronUp size={20} className="text-[var(--text-muted)]" />
                )}
              </button>

            </div>

          </div>

          {/* Legenda */}
          <div className="flex items-center gap-5 flex-wrap mb-6">
            {Object.entries(TIPO_INFO).map(([chave, info]) => (
              <div key={chave} className="flex items-center gap-2">
                <span className={`w-3 h-3 rounded-full ${info.cor}`} />
                <span className="text-sm text-[var(--text-faint)]">{info.label}</span>
              </div>
            ))}
          </div>

          {erro && (
            <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-400">
              {erro}
            </div>
          )}

          {visao === "ano" ? (

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              {Array.from({ length: 12 }).map((_, i) => (
                <MiniMes
                  key={i}
                  mesRef={new Date(mesAtual.getFullYear(), i, 1)}
                  onEscolherDia={escolherDia}
                />
              ))}
            </div>

          ) : (

            <div className={`transition-opacity ${carregando ? "opacity-50" : ""}`}>

              <div className="grid grid-cols-[40px_repeat(7,1fr)] gap-2 mb-2">
                <span />
                {DIAS_SEMANA.map((d) => (
                  <span key={d} className="text-center text-sm font-bold text-[var(--text-faint)] py-2">
                    {d}
                  </span>
                ))}
              </div>

              {semanas.map((semana, i) => (
                <div key={i} className="grid grid-cols-[40px_repeat(7,1fr)] gap-2 mb-2">

                  <span className="text-sm text-[var(--text-faint)] flex items-center justify-center">
                    {numeroSemanaISO(semana[0])}
                  </span>

                  {semana.map((dia) => {

                    const chave = dataISO(dia);
                    const doMes = dia.getMonth() === mesAtual.getMonth();
                    const eventosHoje = eventosMapa[chave] || [];
                    const temNota = (notasMapa[chave] || []).length > 0;
                    const tiposPresentes = [...new Set(eventosHoje.map((e) => e.tipo))];
                    if (temNota) tiposPresentes.push("nota");

                    return (
                      <button
                        key={chave}
                        onClick={() => escolherDia(dia)}
                        className={`
                          h-20 rounded-2xl flex flex-col items-center justify-center gap-1.5
                          transition
                          ${!doMes ? "text-[var(--text-faint)]/40" : "text-[var(--text)]"}
                          ${mesmodia(dia, selecionado) ? "bg-emerald-700/40 border border-emerald-500/30" : "hover:bg-[var(--surface-2)]"}
                          ${mesmodia(dia, hoje) && !mesmodia(dia, selecionado) ? "border border-emerald-500/30" : ""}
                        `}
                      >
                        <span className="text-lg font-semibold">{dia.getDate()}</span>
                        <span className="flex items-center gap-1 h-2">
                          {tiposPresentes.slice(0, 4).map((tipo) => (
                            <span key={tipo} className={`w-1.5 h-1.5 rounded-full ${TIPO_INFO[tipo]?.cor || "bg-gray-400"}`} />
                          ))}
                        </span>
                      </button>
                    );

                  })}

                </div>
              ))}

            </div>

          )}

        </div>

        {/* ========= PAINEL DO DIA ========= */}
        <div className="p-8">

          {!selecionado ? (

            <p className="text-base text-[var(--text-faint)]">Selecione um dia no calendário.</p>

          ) : (

            <>

              <h3 className="text-2xl font-bold text-[var(--text)] capitalize mb-5">
                {selecionado.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}
              </h3>

              {eventosDoDia.length === 0 && notasDoDia.length === 0 && (
                <p className="text-sm text-[var(--text-faint)] mb-4">Nada programado nesse dia.</p>
              )}

              {eventosDoDia.length > 0 && (
                <div className="space-y-2.5 mb-6">
                  {eventosDoDia.map((ev, i) => {
                    const info = TIPO_INFO[ev.tipo] || {};
                    const Icone = info.Icone || CalendarDays;
                    return (
                      <button
                        key={i}
                        onClick={() => router.push(ev.navegacao?.href || "#")}
                        className="w-full flex items-start gap-3 rounded-xl border border-[var(--border-token)] bg-[var(--surface-2)] px-4 py-3 text-left hover:border-emerald-500/30 transition"
                      >
                        <span className={`w-9 h-9 shrink-0 rounded-lg flex items-center justify-center ${info.cor || "bg-gray-400"}/20`}>
                          <Icone size={17} className="text-[var(--text)]" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-[var(--text)] truncate">{ev.titulo}</span>
                          {ev.subtitulo && (
                            <span className="block text-xs text-[var(--text-faint)] truncate">{ev.subtitulo}</span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {notasDoDia.length > 0 && (
                <div className="space-y-2.5 mb-6">
                  {notasDoDia.map((nota) => (
                    <div key={nota.id} className="rounded-xl border border-purple-500/20 bg-purple-500/5 px-4 py-3">

                      {editandoId === nota.id ? (
                        <div className="space-y-2">
                          <textarea
                            rows={2}
                            value={textoEdicao}
                            onChange={(e) => setTextoEdicao(e.target.value)}
                            className="w-full rounded-lg border border-[var(--border-token)] bg-[var(--surface)] p-2 text-sm text-[var(--text)] resize-none"
                          />
                          <div className="flex justify-end gap-2">
                            <Button size="sm" variant="ghost" onClick={() => setEditandoId(null)}>Cancelar</Button>
                            <Button size="sm" onClick={() => salvarEdicao(nota.id)}>Salvar</Button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <p className="text-sm text-[var(--text)] whitespace-pre-wrap">{nota.texto}</p>
                          <div className="flex items-center justify-between mt-1.5">
                            <span className="text-[11px] text-[var(--text-faint)]">
                              {nota.autorNome || "Alguém"}
                            </span>
                            {podeEditar && (
                              <span className="flex items-center gap-1">
                                <button
                                  onClick={() => { setEditandoId(nota.id); setTextoEdicao(nota.texto); }}
                                  className="w-6 h-6 rounded-lg hover:bg-[var(--surface-3)] flex items-center justify-center"
                                >
                                  <Pencil size={12} className="text-[var(--text-faint)]" />
                                </button>
                                <button
                                  onClick={() => excluirNota(nota.id)}
                                  className="w-6 h-6 rounded-lg hover:bg-[var(--surface-3)] flex items-center justify-center"
                                >
                                  <Trash2 size={12} className="text-red-400" />
                                </button>
                              </span>
                            )}
                          </div>
                        </>
                      )}

                    </div>
                  ))}
                </div>
              )}

              {podeEditar && (
                <div className="space-y-2">
                  <textarea
                    rows={3}
                    value={novoTexto}
                    onChange={(e) => setNovoTexto(e.target.value)}
                    placeholder="Escrever um lembrete ou anotação pra esse dia..."
                    className="w-full rounded-xl border border-[var(--border-token)] bg-[var(--surface-2)] p-3 text-sm text-[var(--text)] resize-none"
                  />
                  <div className="flex justify-end">
                    <Button size="sm" loading={salvando} onClick={adicionarNota}>
                      Adicionar anotação
                    </Button>
                  </div>
                </div>
              )}

            </>

          )}

        </div>

      </div>

    </div>

  );

}
