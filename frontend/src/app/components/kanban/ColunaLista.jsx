"use client";

import { useState } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { MoreHorizontal, Plus, X } from "lucide-react";

import CartaoMini from "./CartaoMini";
import ActionMenu from "../ui/ActionMenu";
import { KanbanService } from "../../../services/kanban.service";
import { usePermissao } from "../../../hooks/usePermissao";

const CORES_LISTA = ["#2f9e44", "#e8a100", "#e8590c", "#e03131", "#9c36b5", "#1971c2", "#0c8599", "#495057"];

// Pedido do usuário em 10/12/2026: lista pode virar "automática" --
// cartão nasce/atualiza/arquiva sozinho pra cada registro real que
// bater com essa fonte (ver kanbanSyncService.js no backend).
const FONTES_AUTOMATICAS = [
  { valor: "", rotulo: "Nenhuma (lista livre)" },
  { valor: "RECEITAS_ATRASADAS", rotulo: "Cobranças atrasadas" },
  { valor: "CONTRATOS_ENCERRADOS", rotulo: "Contratos encerrados" },
  { valor: "CONTRATOS_EM_DIA", rotulo: "Inquilinos em dia" },
  { valor: "CONTRATOS_ATRASADO", rotulo: "Inquilinos atrasados" },
  { valor: "CONTRATOS_ATRASADO_3D", rotulo: "Atrasado há 3 dias" },
  { valor: "CONTRATOS_ATRASADO_5D", rotulo: "Atrasado há 5 dias" },
  { valor: "CONTRATOS_ATRASADO_7D", rotulo: "Atrasado há 7 dias ou mais" },
];

export default function ColunaLista({ lista, onAbrirCartao, onAlterado, etiquetasExpandidas, onAlternarEtiquetas }) {

  const podeEditar = usePermissao("kanban.editar");

  const [menuAberto, setMenuAberto] = useState(false);
  const [posicaoMenu, setPosicaoMenu] = useState({ top: 0, left: 0 });
  const [editandoTitulo, setEditandoTitulo] = useState(false);
  const [titulo, setTitulo] = useState(lista.titulo);
  const [adicionandoCartao, setAdicionandoCartao] = useState(false);
  const [novoCartaoTitulo, setNovoCartaoTitulo] = useState("");

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: lista.id,
    data: { tipo: "lista" },
  });

  const { setNodeRef: setDroppableRef } = useDroppable({
    id: lista.id,
    data: { tipo: "lista-area" },
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  async function salvarTitulo() {
    setEditandoTitulo(false);
    if (!titulo.trim() || titulo === lista.titulo) return;
    await KanbanService.atualizarLista(lista.id, { titulo: titulo.trim() });
    onAlterado?.();
  }

  async function escolherCor(cor) {
    await KanbanService.atualizarLista(lista.id, { cor });
    setMenuAberto(false);
    onAlterado?.();
  }

  async function arquivar() {
    if (!confirm("Arquivar esta lista e todos os cartões dela?")) return;
    await KanbanService.arquivarLista(lista.id);
    onAlterado?.();
  }

  async function copiar() {
    await KanbanService.copiarLista(lista.id);
    setMenuAberto(false);
    onAlterado?.();
  }

  async function fixar() {
    await KanbanService.atualizarLista(lista.id, { fixada: !lista.fixada });
    setMenuAberto(false);
    onAlterado?.();
  }

  async function escolherFonteAutomatica(fonteAutomatica) {
    await KanbanService.atualizarLista(lista.id, { fonteAutomatica });
    setMenuAberto(false);
    onAlterado?.();
  }

  async function criarCartao() {
    if (!novoCartaoTitulo.trim()) return;
    await KanbanService.criarCartao(lista.id, { titulo: novoCartaoTitulo.trim() });
    setNovoCartaoTitulo("");
    onAlterado?.();
  }

  return (

    <div
      ref={setNodeRef}
      style={style}
      className="w-72 shrink-0 rounded-2xl bg-[var(--surface-2)] border border-[var(--border-token)] flex flex-col max-h-full"
    >

      <div
        {...attributes}
        {...listeners}
        className="flex items-center justify-between gap-2 px-3 py-2.5 cursor-grab active:cursor-grabbing"
        style={lista.cor ? { borderTop: `3px solid ${lista.cor}`, borderTopLeftRadius: "1rem", borderTopRightRadius: "1rem" } : undefined}
      >

        {editandoTitulo ? (
          <input
            autoFocus
            value={titulo}
            onChange={(e) => setTitulo(e.target.value)}
            onBlur={salvarTitulo}
            onKeyDown={(e) => e.key === "Enter" && salvarTitulo()}
            onPointerDown={(e) => e.stopPropagation()}
            className="flex-1 min-w-0 bg-[var(--surface)] rounded-lg px-2 py-1 text-sm font-bold text-[var(--text)] outline-none"
          />
        ) : (
          <p
            onClick={() => podeEditar && setEditandoTitulo(true)}
            className="flex-1 min-w-0 truncate text-sm font-bold text-[var(--text)]"
          >
            {lista.titulo}
          </p>
        )}

        <span className="text-xs text-[var(--text-faint)] shrink-0">{lista.cartoes.length}</span>

        {podeEditar && (
          <div className="shrink-0">
            <button
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                const rect = e.currentTarget.getBoundingClientRect();
                let left = rect.right - 224;
                if (left < 16) left = 16;
                setPosicaoMenu({ top: rect.bottom + 8, left });
                setMenuAberto((v) => !v);
              }}
              className="p-1 rounded-lg hover:bg-[var(--surface-3)]"
            >
              <MoreHorizontal size={16} className="text-[var(--text-faint)]" />
            </button>

            <ActionMenu open={menuAberto} position={posicaoMenu} onClose={() => setMenuAberto(false)}>

              <div className="p-3">

                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs font-bold text-[var(--text)]">Ações da lista</p>
                  <button onClick={() => setMenuAberto(false)}><X size={14} className="text-[var(--text-faint)]" /></button>
                </div>

                <button onClick={() => { setMenuAberto(false); setAdicionandoCartao(true); }} className="w-full text-left text-xs text-[var(--text-muted)] hover:text-[var(--text)] py-1.5">
                  Adicionar cartão
                </button>
                <button onClick={copiar} className="w-full text-left text-xs text-[var(--text-muted)] hover:text-[var(--text)] py-1.5">
                  Copiar lista
                </button>
                <button onClick={fixar} className="w-full text-left text-xs text-[var(--text-muted)] hover:text-[var(--text)] py-1.5">
                  {lista.fixada ? "Desfixar lista" : "Fixar lista"}
                </button>

                <p className="text-xs font-semibold text-[var(--text-faint)] mt-2 mb-1.5">Fonte automática</p>
                <select
                  value={lista.fonteAutomatica || ""}
                  onChange={(e) => escolherFonteAutomatica(e.target.value)}
                  onClick={(e) => e.stopPropagation()}
                  className="w-full mb-2 rounded-lg border border-[var(--border-token)] bg-[var(--surface)] px-2 py-1.5 text-xs text-[var(--text)]"
                >
                  {FONTES_AUTOMATICAS.map((f) => (
                    <option key={f.valor} value={f.valor}>{f.rotulo}</option>
                  ))}
                </select>
                {lista.fonteAutomatica && (
                  <p className="text-[11px] text-[var(--text-faint)] mb-2">
                    Os cartões dessa lista são criados e removidos sozinhos. Evite editar o título deles manualmente.
                  </p>
                )}

                <p className="text-xs font-semibold text-[var(--text-faint)] mt-2 mb-1.5">Cor da lista</p>
                <div className="flex items-center gap-1.5 flex-wrap mb-2">
                  <button onClick={() => escolherCor(null)} className="w-6 h-6 rounded-md border border-[var(--border-token)]" />
                  {CORES_LISTA.map((cor) => (
                    <button key={cor} onClick={() => escolherCor(cor)} className="w-6 h-6 rounded-md" style={{ backgroundColor: cor }} />
                  ))}
                </div>

                <button onClick={arquivar} className="w-full text-left text-xs text-red-400 hover:text-red-300 py-1.5 border-t border-[var(--border-token)] mt-1 pt-2">
                  Arquivar esta lista
                </button>

              </div>

            </ActionMenu>
          </div>
        )}

      </div>

      <div ref={setDroppableRef} className="flex-1 overflow-y-auto px-2.5 pb-2.5 space-y-2 min-h-[20px]">

        <SortableContext items={lista.cartoes.map((c) => c.id)} strategy={verticalListSortingStrategy}>
          {lista.cartoes.map((cartao) => (
            <CartaoMini
              key={cartao.id}
              cartao={{ ...cartao, listaId: lista.id }}
              onAbrir={onAbrirCartao}
              etiquetasExpandidas={etiquetasExpandidas}
              onAlternarEtiquetas={onAlternarEtiquetas}
            />
          ))}
        </SortableContext>

      </div>

      {podeEditar && (
        <div className="px-2.5 pb-2.5">
          {adicionandoCartao ? (
            <div className="space-y-2">
              <textarea
                autoFocus
                rows={2}
                value={novoCartaoTitulo}
                onChange={(e) => setNovoCartaoTitulo(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    criarCartao();
                  }
                }}
                placeholder="Título do cartão"
                className="w-full rounded-xl border border-[var(--border-token)] bg-[var(--surface)] p-2 text-sm text-[var(--text)] resize-none"
              />
              <div className="flex items-center gap-2">
                <button onClick={criarCartao} className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition">
                  Adicionar
                </button>
                <button onClick={() => { setAdicionandoCartao(false); setNovoCartaoTitulo(""); }} className="p-1.5">
                  <X size={16} className="text-[var(--text-faint)]" />
                </button>
              </div>
            </div>
          ) : (
            <button
              onClick={() => setAdicionandoCartao(true)}
              className="w-full flex items-center gap-1.5 px-2 py-2 rounded-xl hover:bg-[var(--surface-3)] text-xs font-semibold text-[var(--text-faint)] transition"
            >
              <Plus size={14} /> Adicionar um cartão
            </button>
          )}
        </div>
      )}

    </div>

  );

}
