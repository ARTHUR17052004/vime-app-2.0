"use client";

import { useEffect, useRef, useState } from "react";
import { Send, Terminal, User, Plus, Trash2, History, X, Loader2 } from "lucide-react";

import { AssistenteService } from "@/services/assistente.service";
import { useIsMobile } from "../../../hooks/useIsMobile";

function formatarQuando(data) {

  const d = new Date(data);
  const hoje = new Date();
  const ontem = new Date(hoje);
  ontem.setDate(ontem.getDate() - 1);

  const mesmoDia = (a, b) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

  if (mesmoDia(d, hoje)) {
    return d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  }

  if (mesmoDia(d, ontem)) return "Ontem";

  return d.toLocaleDateString("pt-BR").slice(0, 5);

}

// Render simples: separa blocos ```código``` do resto do texto, pra
// não jogar trecho de código junto do texto corrido sem distinção
// nenhuma -- a resposta do Assistente cita arquivo/trecho com
// frequência (ver assistenteService.js, PROMPT_SISTEMA).
function ConteudoMensagem({ texto }) {

  const partes = texto.split(/```([\s\S]*?)```/g);

  return (
    <div className="whitespace-pre-wrap break-words text-sm leading-relaxed">
      {partes.map((parte, i) =>
        i % 2 === 1 ? (
          <pre
            key={i}
            className="my-2 overflow-x-auto rounded-lg bg-black/40 border border-[var(--border-token)] p-3 text-xs font-mono text-emerald-300"
          >
            {parte.replace(/^\w*\n/, "").trim()}
          </pre>
        ) : (
          <span key={i}>{parte}</span>
        )
      )}
    </div>
  );

}

export default function AssistenteTecnicoChat() {

  const isMobile = useIsMobile();

  const [conversaId, setConversaId] = useState(null);
  const [mensagens, setMensagens] = useState([]);
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");

  const [conversas, setConversas] = useState([]);
  const [historicoAberto, setHistoricoAberto] = useState(false);

  const fimDaListaRef = useRef(null);
  const carregandoHistoricoRef = useRef(false);

  useEffect(() => {
    fimDaListaRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [mensagens, enviando]);

  const carregarConversas = async () => {

    try {
      const resposta = await AssistenteService.listarConversas();
      setConversas(resposta.data || resposta || []);
    } catch {
      // Falha ao listar histórico não trava o chat em si -- só o painel
      // de histórico fica vazio.
    }

  };

  useEffect(() => {
    carregarConversas();
  }, []);

  const abrirConversa = async (id) => {

    if (carregandoHistoricoRef.current) return;
    carregandoHistoricoRef.current = true;

    try {

      const resposta = await AssistenteService.buscarConversa(id);
      const conversa = resposta.data || resposta;

      setConversaId(conversa.id);
      setMensagens(
        (conversa.mensagens || []).map((m) => ({ role: m.role, texto: m.conteudo }))
      );
      setHistoricoAberto(false);
      setErro("");

    } catch (err) {
      setErro(err.message || "Não foi possível abrir essa conversa.");
    } finally {
      carregandoHistoricoRef.current = false;
    }

  };

  const novaConversa = () => {
    setConversaId(null);
    setMensagens([]);
    setErro("");
    setHistoricoAberto(false);
  };

  const excluirConversa = async (id, evento) => {

    evento?.stopPropagation();

    try {
      await AssistenteService.excluirConversa(id);
      setConversas((atual) => atual.filter((c) => c.id !== id));
      if (id === conversaId) novaConversa();
    } catch {
      // Silencioso -- a lista só não atualiza, sem travar o resto.
    }

  };

  const enviar = async () => {

    const pergunta = texto.trim();

    if (!pergunta || enviando) return;

    setTexto("");
    setErro("");
    setMensagens((atual) => [...atual, { role: "user", texto: pergunta }]);
    setEnviando(true);

    try {

      const resposta = await AssistenteService.chat({ conversaId, mensagem: pergunta });
      const dados = resposta.data || resposta;

      setConversaId(dados.conversaId);
      setMensagens((atual) => [...atual, { role: "assistant", texto: dados.texto }]);

      carregarConversas();

    } catch (err) {

      setErro(err.message || "Não foi possível falar com o Assistente agora.");
      setMensagens((atual) => [...atual, { role: "assistant", texto: "Não consegui responder agora. Tente de novo em instantes." }]);

    } finally {
      setEnviando(false);
    }

  };

  const handleKeyDown = (evento) => {
    if (evento.key === "Enter" && !evento.shiftKey) {
      evento.preventDefault();
      enviar();
    }
  };

  return (

    <div className="flex h-[calc(100vh-180px)] min-h-[480px] rounded-2xl border border-[var(--border-token)] bg-[var(--surface)] overflow-hidden">

      {/* Histórico -- painel fixo no desktop, drawer sobreposto no mobile */}
      <div
        className={`
          ${isMobile ? "fixed inset-0 z-40 bg-black/60" : "hidden"}
          ${isMobile && !historicoAberto ? "pointer-events-none opacity-0" : ""}
          transition-opacity
        `}
        onClick={() => setHistoricoAberto(false)}
      >
        <div
          className={`
            w-72 h-full bg-[var(--surface)] border-r border-[var(--border-token)]
            transition-transform
            ${historicoAberto ? "translate-x-0" : "-translate-x-full"}
          `}
          onClick={(e) => e.stopPropagation()}
        >
          <PainelHistorico
            conversas={conversas}
            conversaId={conversaId}
            onSelecionar={abrirConversa}
            onExcluir={excluirConversa}
            onNova={novaConversa}
            onFechar={() => setHistoricoAberto(false)}
          />
        </div>
      </div>

      {!isMobile && (
        <div className="w-72 shrink-0 border-r border-[var(--border-token)]">
          <PainelHistorico
            conversas={conversas}
            conversaId={conversaId}
            onSelecionar={abrirConversa}
            onExcluir={excluirConversa}
            onNova={novaConversa}
          />
        </div>
      )}

      {/* Chat */}
      <div className="flex-1 flex flex-col min-w-0">

        <div className="flex items-center gap-3 px-4 py-3 border-b border-[var(--border-token)]">

          {isMobile && (
            <button
              onClick={() => setHistoricoAberto(true)}
              className="w-9 h-9 shrink-0 rounded-xl bg-[var(--surface-2)] border border-[var(--border-token)] flex items-center justify-center"
            >
              <History size={16} />
            </button>
          )}

          <div className="w-9 h-9 shrink-0 rounded-xl bg-emerald-500/15 border border-emerald-500/20 flex items-center justify-center">
            <Terminal size={16} className="text-emerald-400" />
          </div>

          <div className="min-w-0">
            <p className="text-sm font-bold truncate">Assistente Técnico</p>
            <p className="text-xs text-[var(--text-muted)] truncate">Lê código-fonte e consulta o banco em tempo real</p>
          </div>

        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">

          {mensagens.length === 0 && (
            <div className="h-full flex flex-col items-center justify-center text-center gap-2 text-[var(--text-muted)]">
              <Terminal size={32} className="opacity-40" />
              <p className="text-sm max-w-xs">
                Pergunte sobre dados reais do sistema ou sobre como alguma parte do código funciona -- ele lê o código-fonte e consulta o banco pra responder.
              </p>
            </div>
          )}

          {mensagens.map((m, i) => (
            <div key={i} className={`flex gap-2 ${m.role === "user" ? "justify-end" : "justify-start"}`}>

              {m.role === "assistant" && (
                <div className="w-7 h-7 shrink-0 rounded-lg bg-emerald-500/15 border border-emerald-500/20 flex items-center justify-center mt-1">
                  <Terminal size={13} className="text-emerald-400" />
                </div>
              )}

              <div
                className={`
                  max-w-[85%] rounded-2xl px-4 py-2.5
                  ${m.role === "user"
                    ? "bg-emerald-600 text-white"
                    : "bg-[var(--surface-2)] border border-[var(--border-token)]"}
                `}
              >
                <ConteudoMensagem texto={m.texto} />
              </div>

              {m.role === "user" && (
                <div className="w-7 h-7 shrink-0 rounded-lg bg-[var(--surface-2)] border border-[var(--border-token)] flex items-center justify-center mt-1">
                  <User size={13} />
                </div>
              )}

            </div>
          ))}

          {enviando && (
            <div className="flex gap-2 justify-start">
              <div className="w-7 h-7 shrink-0 rounded-lg bg-emerald-500/15 border border-emerald-500/20 flex items-center justify-center mt-1">
                <Terminal size={13} className="text-emerald-400" />
              </div>
              <div className="rounded-2xl px-4 py-2.5 bg-[var(--surface-2)] border border-[var(--border-token)] flex items-center gap-2 text-sm text-[var(--text-muted)]">
                <Loader2 size={14} className="animate-spin" />
                Investigando...
              </div>
            </div>
          )}

          <div ref={fimDaListaRef} />

        </div>

        {erro && (
          <div className="px-4 pb-2">
            <p className="text-xs text-red-300">{erro}</p>
          </div>
        )}

        <div className="p-3 border-t border-[var(--border-token)] flex items-end gap-2">

          <textarea
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Pergunte sobre dados ou código do sistema..."
            rows={1}
            disabled={enviando}
            className="
              flex-1 resize-none rounded-xl
              bg-[var(--surface-2)] border border-[var(--border-token)]
              px-4 py-2.5 text-sm
              focus:outline-none focus:ring-2 focus:ring-emerald-500/40
              max-h-32
            "
          />

          <button
            onClick={enviar}
            disabled={enviando || !texto.trim()}
            className="
              w-10 h-10 shrink-0 rounded-xl
              bg-emerald-600 hover:bg-emerald-500
              disabled:opacity-40 disabled:cursor-not-allowed
              flex items-center justify-center text-white
              transition
            "
          >
            <Send size={16} />
          </button>

        </div>

      </div>

    </div>

  );

}

function PainelHistorico({ conversas, conversaId, onSelecionar, onExcluir, onNova, onFechar }) {

  return (
    <div className="flex flex-col h-full">

      <div className="flex items-center justify-between gap-2 p-3 border-b border-[var(--border-token)]">
        <button
          onClick={onNova}
          className="flex-1 flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold px-3 py-2 transition"
        >
          <Plus size={15} />
          Nova conversa
        </button>

        {onFechar && (
          <button onClick={onFechar} className="w-9 h-9 shrink-0 rounded-xl bg-[var(--surface-2)] border border-[var(--border-token)] flex items-center justify-center">
            <X size={15} />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto">

        {conversas.length === 0 && (
          <p className="text-xs text-[var(--text-muted)] text-center p-4">Nenhuma conversa ainda.</p>
        )}

        {conversas.map((c) => (
          <button
            key={c.id}
            onClick={() => onSelecionar(c.id)}
            className={`
              w-full text-left px-3 py-3 border-b border-[var(--border-token)]
              hover:bg-[var(--surface-2)] transition flex items-center gap-2
              ${c.id === conversaId ? "bg-[var(--surface-2)]" : ""}
            `}
          >
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold truncate">{c.titulo}</p>
              <p className="text-[10px] text-[var(--text-muted)]">{formatarQuando(c.updatedAt)}</p>
            </div>

            <span
              onClick={(e) => onExcluir(c.id, e)}
              className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-[var(--text-muted)] hover:text-red-400 hover:bg-red-500/10 transition"
            >
              <Trash2 size={13} />
            </span>
          </button>
        ))}

      </div>

    </div>
  );

}
