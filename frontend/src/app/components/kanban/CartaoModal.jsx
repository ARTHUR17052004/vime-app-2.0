"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Circle,
  CheckCircle2,
  Tag,
  Clock,
  ListChecks,
  Plus,
  X,
  Trash2,
  Archive,
  Pencil,
} from "lucide-react";

import Modal from "../ui/Modal";
import Button from "../ui/Button";
import ActionMenu from "../ui/ActionMenu";
import { KanbanService } from "../../../services/kanban.service";
import { usePermissao } from "../../../hooks/usePermissao";

const PALETA = ["#2f9e44", "#e8a100", "#e8590c", "#e03131", "#9c36b5", "#1971c2", "#0c8599", "#66a80f", "#c2255c", "#495057"];

function paraInputDatetime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function CartaoModal({ cartaoId, onClose, onAlterado }) {

  const podeEditar = usePermissao("kanban.editar");

  const [cartao, setCartao] = useState(null);
  const [etiquetasDisponiveis, setEtiquetasDisponiveis] = useState([]);
  const [carregando, setCarregando] = useState(true);

  const [titulo, setTitulo] = useState("");
  const [descricao, setDescricao] = useState("");

  const [painelAberto, setPainelAberto] = useState(null); // "etiquetas" | "datas" | "checklist" | null
  const [posicaoPainel, setPosicaoPainel] = useState({ top: 0, left: 0 });
  const [novaEtiquetaNome, setNovaEtiquetaNome] = useState("");
  const [novaEtiquetaCor, setNovaEtiquetaCor] = useState(PALETA[0]);
  const [editandoEtiquetaId, setEditandoEtiquetaId] = useState(null);

  const [dataInicio, setDataInicio] = useState("");
  const [dataEntrega, setDataEntrega] = useState("");

  const [novoChecklistTitulo, setNovoChecklistTitulo] = useState("");
  const [novoItemTexto, setNovoItemTexto] = useState({});

  const descricaoRef = useRef(null);

  const carregar = useCallback(async () => {

    try {

      setCarregando(true);

      const [respostaCartao, respostaEtiquetas] = await Promise.all([
        KanbanService.obterCartao(cartaoId),
        KanbanService.listarEtiquetas(),
      ]);

      const c = respostaCartao.data;
      setCartao(c);
      setTitulo(c.titulo);
      setDescricao(c.descricao || "");
      setDataInicio(paraInputDatetime(c.dataInicio));
      setDataEntrega(paraInputDatetime(c.dataEntrega));
      setEtiquetasDisponiveis(respostaEtiquetas.data || []);

    } catch {

      alert("Não foi possível carregar o cartão.");
      onClose?.();

    } finally {

      setCarregando(false);

    }

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartaoId]);

  useEffect(() => {

    // eslint-disable-next-line react-hooks/set-state-in-effect
    carregar();

  }, [carregar]);

  function abrirPainel(e, nome) {
    if (painelAberto === nome) {
      setPainelAberto(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    setPosicaoPainel({ top: rect.bottom + 8, left: rect.left });
    setPainelAberto(nome);
  }

  async function atualizar(dados) {
    await KanbanService.atualizarCartao(cartaoId, dados);
    await carregar();
    onAlterado?.();
  }

  async function salvarTitulo() {
    if (!titulo.trim() || titulo === cartao.titulo) return;
    await atualizar({ titulo: titulo.trim() });
  }

  async function salvarDescricao() {
    if (descricao === (cartao.descricao || "")) return;
    await atualizar({ descricao });
  }

  async function alternarConcluido() {
    await atualizar({ concluido: !cartao.concluido });
  }

  async function salvarDatas() {
    await atualizar({
      dataInicio: dataInicio ? new Date(dataInicio).toISOString() : null,
      dataEntrega: dataEntrega ? new Date(dataEntrega).toISOString() : null,
    });
    setPainelAberto(null);
  }

  async function criarEtiqueta() {
    if (!novaEtiquetaNome.trim()) return;
    await KanbanService.criarEtiqueta({ nome: novaEtiquetaNome.trim(), cor: novaEtiquetaCor });
    setNovaEtiquetaNome("");
    await carregar();
  }

  async function salvarEdicaoEtiqueta(id, nome, cor) {
    await KanbanService.atualizarEtiqueta(id, { nome, cor });
    setEditandoEtiquetaId(null);
    await carregar();
  }

  async function excluirEtiquetaDoQuadro(id) {
    if (!confirm("Excluir esta etiqueta? Ela sai de todos os cartões que a usam.")) return;
    await KanbanService.excluirEtiqueta(id);
    await carregar();
  }

  async function alternarEtiquetaNoCartao(etiquetaId) {
    await KanbanService.alternarEtiquetaCartao(cartaoId, etiquetaId);
    await carregar();
    onAlterado?.();
  }

  async function adicionarChecklist() {
    await KanbanService.criarChecklist(cartaoId, { titulo: novoChecklistTitulo.trim() || "Checklist" });
    setNovoChecklistTitulo("");
    setPainelAberto(null);
    await carregar();
  }

  async function excluirChecklistDoCartao(id) {
    if (!confirm("Excluir este checklist?")) return;
    await KanbanService.excluirChecklist(id);
    await carregar();
    onAlterado?.();
  }

  async function adicionarItem(checklistId) {
    const texto = (novoItemTexto[checklistId] || "").trim();
    if (!texto) return;
    await KanbanService.criarItemChecklist(checklistId, { texto });
    setNovoItemTexto((atual) => ({ ...atual, [checklistId]: "" }));
    await carregar();
    onAlterado?.();
  }

  async function alternarItem(item) {
    await KanbanService.atualizarItemChecklist(item.id, { concluido: !item.concluido });
    await carregar();
    onAlterado?.();
  }

  async function excluirItem(id) {
    await KanbanService.excluirItemChecklist(id);
    await carregar();
    onAlterado?.();
  }

  async function arquivarCartao() {
    if (!confirm("Arquivar este cartão? Ele sai do quadro.")) return;
    await KanbanService.arquivarCartao(cartaoId);
    onAlterado?.();
    onClose?.();
  }

  const etiquetasDoCartaoIds = new Set((cartao?.etiquetas || []).map((e) => e.id));

  return (

    <Modal open size="lg" onClose={onClose}>

      {carregando || !cartao ? (

        <div className="py-10 text-center text-[var(--text-faint)]">Carregando...</div>

      ) : (

        <div className="grid lg:grid-cols-[1fr_260px] gap-8">

          {/* ========= CONTEÚDO ========= */}
          <div className="min-w-0">

            <div className="flex items-start gap-3 mb-4">

              <button
                onClick={podeEditar ? alternarConcluido : undefined}
                className="mt-1 shrink-0"
                title={cartao.concluido ? "Marcar como não concluído" : "Marcar como concluído"}
              >
                {cartao.concluido ? (
                  <CheckCircle2 size={22} className="text-emerald-400" />
                ) : (
                  <Circle size={22} className="text-[var(--text-faint)]" />
                )}
              </button>

              <input
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                onBlur={salvarTitulo}
                disabled={!podeEditar}
                className="flex-1 min-w-0 bg-transparent text-xl font-bold text-[var(--text)] outline-none border-b border-transparent focus:border-emerald-500/40 pb-1"
              />

            </div>

            {(cartao.etiquetas.length > 0 || cartao.dataEntrega) && (
              <div className="flex flex-wrap items-center gap-2 mb-5 ml-9">

                {cartao.etiquetas.map((e) => (
                  <span
                    key={e.id}
                    className="px-2.5 py-1 rounded-lg text-xs font-bold text-white"
                    style={{ backgroundColor: e.cor }}
                  >
                    {e.nome}
                  </span>
                ))}

                {cartao.dataEntrega && (
                  <span className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-[var(--surface-2)] text-[var(--text-muted)]">
                    <Clock size={12} />
                    {new Date(cartao.dataEntrega).toLocaleDateString("pt-BR")}
                  </span>
                )}

              </div>
            )}

            {podeEditar && (
              <div className="flex items-center gap-2 flex-wrap mb-6 ml-9">

                <button
                  onClick={(e) => abrirPainel(e, "etiquetas")}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--surface-2)] hover:bg-[var(--surface-3)] text-xs font-semibold text-[var(--text-muted)] transition"
                >
                  <Tag size={13} /> Etiquetas
                </button>

                <button
                  onClick={(e) => abrirPainel(e, "datas")}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--surface-2)] hover:bg-[var(--surface-3)] text-xs font-semibold text-[var(--text-muted)] transition"
                >
                  <Clock size={13} /> Datas
                </button>

                <button
                  onClick={(e) => abrirPainel(e, "checklist")}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--surface-2)] hover:bg-[var(--surface-3)] text-xs font-semibold text-[var(--text-muted)] transition"
                >
                  <ListChecks size={13} /> Checklist
                </button>

                <ActionMenu open={painelAberto === "etiquetas"} position={posicaoPainel} onClose={() => setPainelAberto(null)} width={288}>
                  <div className="p-4">

                    <div className="flex items-center justify-between mb-3">
                      <p className="text-sm font-bold text-[var(--text)]">Etiquetas</p>
                      <button onClick={() => setPainelAberto(null)}><X size={16} className="text-[var(--text-faint)]" /></button>
                    </div>

                    <div className="space-y-1.5 max-h-56 overflow-y-auto">
                      {etiquetasDisponiveis.map((et) => (
                        <div key={et.id} className="flex items-center gap-2">

                          {editandoEtiquetaId === et.id ? (
                            <EditorEtiqueta
                              etiqueta={et}
                              onSalvar={(nome, cor) => salvarEdicaoEtiqueta(et.id, nome, cor)}
                              onCancelar={() => setEditandoEtiquetaId(null)}
                            />
                          ) : (
                            <>
                              <button
                                onClick={() => alternarEtiquetaNoCartao(et.id)}
                                className="flex-1 flex items-center justify-between px-3 py-2 rounded-lg text-xs font-bold text-white"
                                style={{ backgroundColor: et.cor, opacity: etiquetasDoCartaoIds.has(et.id) ? 1 : 0.45 }}
                              >
                                {et.nome}
                                {etiquetasDoCartaoIds.has(et.id) && <CheckCircle2 size={14} />}
                              </button>
                              <button onClick={() => setEditandoEtiquetaId(et.id)} className="p-1.5 text-[var(--text-faint)] hover:text-[var(--text)]">
                                <Pencil size={13} />
                              </button>
                              <button onClick={() => excluirEtiquetaDoQuadro(et.id)} className="p-1.5 text-[var(--text-faint)] hover:text-red-400">
                                <Trash2 size={13} />
                              </button>
                            </>
                          )}

                        </div>
                      ))}
                    </div>

                    <div className="border-t border-[var(--border-token)] mt-3 pt-3 space-y-2">
                      <p className="text-xs font-semibold text-[var(--text-faint)]">Criar nova etiqueta</p>
                      <input
                        value={novaEtiquetaNome}
                        onChange={(e) => setNovaEtiquetaNome(e.target.value)}
                        placeholder="Nome da etiqueta"
                        className="w-full rounded-lg border border-[var(--border-token)] bg-[var(--surface-2)] px-3 py-1.5 text-xs text-[var(--text)]"
                      />
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {PALETA.map((cor) => (
                          <button
                            key={cor}
                            onClick={() => setNovaEtiquetaCor(cor)}
                            className={`w-6 h-6 rounded-md ${novaEtiquetaCor === cor ? "ring-2 ring-offset-2 ring-offset-[var(--surface)] ring-emerald-400" : ""}`}
                            style={{ backgroundColor: cor }}
                          />
                        ))}
                      </div>
                      <Button size="sm" onClick={criarEtiqueta} className="w-full justify-center">Criar</Button>
                    </div>

                  </div>
                </ActionMenu>

                <ActionMenu open={painelAberto === "datas"} position={posicaoPainel} onClose={() => setPainelAberto(null)} width={288}>
                  <div className="p-4 space-y-3">

                    <div className="flex items-center justify-between">
                      <p className="text-sm font-bold text-[var(--text)]">Datas</p>
                      <button onClick={() => setPainelAberto(null)}><X size={16} className="text-[var(--text-faint)]" /></button>
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-[var(--text-faint)] block mb-1">Início</label>
                      <input
                        type="datetime-local"
                        value={dataInicio}
                        onChange={(e) => setDataInicio(e.target.value)}
                        className="w-full rounded-lg border border-[var(--border-token)] bg-[var(--surface-2)] px-2 py-1.5 text-xs text-[var(--text)]"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-[var(--text-faint)] block mb-1">Entrega</label>
                      <input
                        type="datetime-local"
                        value={dataEntrega}
                        onChange={(e) => setDataEntrega(e.target.value)}
                        className="w-full rounded-lg border border-[var(--border-token)] bg-[var(--surface-2)] px-2 py-1.5 text-xs text-[var(--text)]"
                      />
                    </div>

                    <Button size="sm" onClick={salvarDatas} className="w-full justify-center">Salvar</Button>

                  </div>
                </ActionMenu>

                <ActionMenu open={painelAberto === "checklist"} position={posicaoPainel} onClose={() => setPainelAberto(null)} width={288}>
                  <div className="p-4 space-y-2">

                    <div className="flex items-center justify-between">
                      <p className="text-sm font-bold text-[var(--text)]">Novo checklist</p>
                      <button onClick={() => setPainelAberto(null)}><X size={16} className="text-[var(--text-faint)]" /></button>
                    </div>

                    <input
                      value={novoChecklistTitulo}
                      onChange={(e) => setNovoChecklistTitulo(e.target.value)}
                      placeholder="Checklist"
                      className="w-full rounded-lg border border-[var(--border-token)] bg-[var(--surface-2)] px-3 py-1.5 text-xs text-[var(--text)]"
                    />
                    <Button size="sm" onClick={adicionarChecklist} className="w-full justify-center">Adicionar</Button>

                  </div>
                </ActionMenu>

              </div>
            )}

            <div className="mb-6">
              <p className="text-sm font-bold text-[var(--text)] mb-2">Descrição</p>
              <textarea
                ref={descricaoRef}
                rows={3}
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                onBlur={salvarDescricao}
                disabled={!podeEditar}
                placeholder="Adicione uma descrição mais detalhada..."
                className="w-full rounded-xl border border-[var(--border-token)] bg-[var(--surface-2)] p-3 text-sm text-[var(--text)] resize-none disabled:opacity-60"
              />
            </div>

            {cartao.checklists.map((checklist) => {

              const total = checklist.itens.length;
              const feitos = checklist.itens.filter((i) => i.concluido).length;
              const pct = total > 0 ? Math.round((feitos / total) * 100) : 0;

              return (
                <div key={checklist.id} className="mb-6">

                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <ListChecks size={16} className="text-[var(--text-muted)]" />
                      <p className="text-sm font-bold text-[var(--text)]">{checklist.titulo}</p>
                    </div>
                    {podeEditar && (
                      <button onClick={() => excluirChecklistDoCartao(checklist.id)} className="text-xs text-[var(--text-faint)] hover:text-red-400">
                        Excluir
                      </button>
                    )}
                  </div>

                  {total > 0 && (
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-xs font-semibold text-[var(--text-faint)] w-9">{pct}%</span>
                      <div className="flex-1 h-1.5 rounded-full bg-[var(--surface-2)] overflow-hidden">
                        <div className="h-full bg-emerald-500" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  )}

                  <div className="space-y-1">
                    {checklist.itens.map((item) => (
                      <div key={item.id} className="flex items-center gap-2 group">
                        <input
                          type="checkbox"
                          checked={item.concluido}
                          disabled={!podeEditar}
                          onChange={() => alternarItem(item)}
                          className="accent-emerald-500"
                        />
                        <span className={`flex-1 text-sm ${item.concluido ? "line-through text-[var(--text-faint)]" : "text-[var(--text)]"}`}>
                          {item.texto}
                        </span>
                        {podeEditar && (
                          <button onClick={() => excluirItem(item.id)} className="opacity-0 group-hover:opacity-100 transition">
                            <X size={13} className="text-[var(--text-faint)] hover:text-red-400" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  {podeEditar && (
                    <div className="flex items-center gap-2 mt-2">
                      <input
                        value={novoItemTexto[checklist.id] || ""}
                        onChange={(e) => setNovoItemTexto((atual) => ({ ...atual, [checklist.id]: e.target.value }))}
                        onKeyDown={(e) => e.key === "Enter" && adicionarItem(checklist.id)}
                        placeholder="Adicionar um item"
                        className="flex-1 rounded-lg border border-[var(--border-token)] bg-[var(--surface-2)] px-3 py-1.5 text-xs text-[var(--text)]"
                      />
                      <button onClick={() => adicionarItem(checklist.id)} className="p-1.5 rounded-lg bg-[var(--surface-2)] hover:bg-[var(--surface-3)]">
                        <Plus size={14} className="text-[var(--text-muted)]" />
                      </button>
                    </div>
                  )}

                </div>
              );

            })}

            {podeEditar && (
              <button
                onClick={arquivarCartao}
                className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-faint)] hover:text-red-400 transition"
              >
                <Archive size={13} /> Arquivar cartão
              </button>
            )}

          </div>

          {/* ========= ATIVIDADE ========= */}
          <div className="border-t lg:border-t-0 lg:border-l border-[var(--border-token)] pt-6 lg:pt-0 lg:pl-6">

            <p className="text-sm font-bold text-[var(--text)] mb-3">Atividade</p>

            <div className="space-y-3 max-h-[480px] overflow-y-auto">
              {cartao.atividades.map((a) => (
                <div key={a.id} className="text-xs">
                  <p className="text-[var(--text-muted)]">{a.texto}</p>
                  <p className="text-[var(--text-faint)] mt-0.5">
                    {new Date(a.createdAt).toLocaleString("pt-BR")}
                  </p>
                </div>
              ))}
            </div>

          </div>

        </div>

      )}

    </Modal>

  );

}

function EditorEtiqueta({ etiqueta, onSalvar, onCancelar }) {

  const [nome, setNome] = useState(etiqueta.nome);
  const [cor, setCor] = useState(etiqueta.cor);

  return (
    <div className="flex-1 space-y-2 py-1">
      <input
        value={nome}
        onChange={(e) => setNome(e.target.value)}
        className="w-full rounded-lg border border-[var(--border-token)] bg-[var(--surface-2)] px-2 py-1 text-xs text-[var(--text)]"
      />
      <div className="flex items-center gap-1.5 flex-wrap">
        {PALETA.map((c) => (
          <button
            key={c}
            onClick={() => setCor(c)}
            className={`w-5 h-5 rounded-md ${cor === c ? "ring-2 ring-offset-1 ring-offset-[var(--surface)] ring-emerald-400" : ""}`}
            style={{ backgroundColor: c }}
          />
        ))}
      </div>
      <div className="flex gap-2">
        <Button size="sm" onClick={() => onSalvar(nome, cor)}>Salvar</Button>
        <Button size="sm" variant="ghost" onClick={onCancelar}>Cancelar</Button>
      </div>
    </div>
  );

}
