"use client";

import { useCallback, useEffect, useState } from "react";
import {
  DndContext,
  closestCorners,
  PointerSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  horizontalListSortingStrategy,
} from "@dnd-kit/sortable";
import { Plus, X } from "lucide-react";

import ColunaLista from "./ColunaLista";
import CartaoModal from "./CartaoModal";
import { KanbanService } from "../../../services/kanban.service";
import { usePermissao } from "../../../hooks/usePermissao";

function encontrarLista(listas, cartaoId) {
  return listas.find((l) => l.cartoes.some((c) => c.id === cartaoId));
}

export default function KanbanBoard() {

  const podeEditar = usePermissao("kanban.editar");

  const [listas, setListas] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");

  const [cartaoAberto, setCartaoAberto] = useState(null);
  const [adicionandoLista, setAdicionandoLista] = useState(false);
  const [novaListaTitulo, setNovaListaTitulo] = useState("");

  // Mesmo comportamento do Trello: clicar em qualquer etiqueta alterna
  // TODO o quadro entre "só cor" e "cor + nome" -- preferência pessoal
  // de visualização, sem efeito nos dados, por isso fica só no
  // localStorage (não precisa ir pro banco nem variar por conta).
  const [etiquetasExpandidas, setEtiquetasExpandidas] = useState(false);

  useEffect(() => {
    try {
      setEtiquetasExpandidas(localStorage.getItem("kanban_etiquetas_expandidas") === "1");
    } catch {}
  }, []);

  function alternarEtiquetas() {
    setEtiquetasExpandidas((atual) => {
      const novo = !atual;
      try { localStorage.setItem("kanban_etiquetas_expandidas", novo ? "1" : "0"); } catch {}
      return novo;
    });
  }

  const sensores = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } })
  );

  const carregar = useCallback(async () => {

    try {

      setErro("");
      const resposta = await KanbanService.quadro();
      setListas(resposta.data || []);

    } catch (err) {

      setErro(err.message || "Não foi possível carregar o quadro.");

    } finally {

      setCarregando(false);

    }

  }, []);

  useEffect(() => {

    // eslint-disable-next-line react-hooks/set-state-in-effect
    carregar();

  }, [carregar]);

  async function criarLista() {
    if (!novaListaTitulo.trim()) return;
    await KanbanService.criarLista({ titulo: novaListaTitulo.trim() });
    setNovaListaTitulo("");
    setAdicionandoLista(false);
    carregar();
  }

  function aoArrastarSobre(event) {

    const { active, over } = event;
    if (!over) return;
    if (active.data.current?.tipo !== "cartao") return;

    const activeId = active.id;
    const overId = over.id;
    if (activeId === overId) return;

    setListas((atuais) => {

      const listaOrigem = encontrarLista(atuais, activeId);
      const overEhCartao = over.data.current?.tipo === "cartao";
      const listaDestino = overEhCartao ? encontrarLista(atuais, overId) : atuais.find((l) => l.id === overId);

      if (!listaOrigem || !listaDestino || listaOrigem.id === listaDestino.id) return atuais;

      const novas = atuais.map((l) => ({ ...l, cartoes: [...l.cartoes] }));
      const lOrigem = novas.find((l) => l.id === listaOrigem.id);
      const lDestino = novas.find((l) => l.id === listaDestino.id);

      const idxOrigem = lOrigem.cartoes.findIndex((c) => c.id === activeId);
      const [movido] = lOrigem.cartoes.splice(idxOrigem, 1);

      const idxDestino = overEhCartao ? lDestino.cartoes.findIndex((c) => c.id === overId) : lDestino.cartoes.length;
      lDestino.cartoes.splice(idxDestino, 0, movido);

      return novas;

    });

  }

  function aoSoltar(event) {

    const { active, over } = event;
    if (!over) return;

    if (active.data.current?.tipo === "lista") {

      if (active.id === over.id) return;

      setListas((atuais) => {
        const oldIndex = atuais.findIndex((l) => l.id === active.id);
        const newIndex = atuais.findIndex((l) => l.id === over.id);
        if (oldIndex === -1 || newIndex === -1) return atuais;
        const novas = arrayMove(atuais, oldIndex, newIndex);
        KanbanService.reordenarListas(novas.map((l) => l.id)).catch(() => {});
        return novas;
      });

      return;

    }

    const cartaoId = active.id;

    setListas((atuais) => {

      const listaAtual = encontrarLista(atuais, cartaoId);
      if (!listaAtual) return atuais;

      let novas = atuais;

      if (over.data.current?.tipo === "cartao" && over.id !== cartaoId) {
        const listaDoOver = encontrarLista(atuais, over.id);
        if (listaDoOver && listaDoOver.id === listaAtual.id) {
          const oldIndex = listaAtual.cartoes.findIndex((c) => c.id === cartaoId);
          const newIndex = listaAtual.cartoes.findIndex((c) => c.id === over.id);
          if (oldIndex !== newIndex) {
            novas = atuais.map((l) => (l.id === listaAtual.id ? { ...l, cartoes: arrayMove(l.cartoes, oldIndex, newIndex) } : l));
          }
        }
      }

      const listaFinal = novas.find((l) => l.cartoes.some((c) => c.id === cartaoId));
      if (listaFinal) {
        const ids = listaFinal.cartoes.map((c) => c.id);
        KanbanService.moverCartao(cartaoId, { listaId: listaFinal.id, ids }).catch(() => {});
      }

      return novas;

    });

  }

  if (carregando) {
    return (
      <div className="rounded-3xl border border-[var(--border-token)] bg-[var(--surface)] shadow-xl py-16 text-center text-[var(--text-faint)]">
        Carregando quadro...
      </div>
    );
  }

  return (

    <div className="rounded-3xl border border-[var(--border-token)] bg-[var(--surface)] shadow-xl p-6">

      {erro && (
        <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-400">
          {erro}
        </div>
      )}

      <DndContext
        sensors={sensores}
        collisionDetection={closestCorners}
        onDragOver={aoArrastarSobre}
        onDragEnd={aoSoltar}
      >

        <div className="flex items-start gap-4 overflow-x-auto pb-4" style={{ maxHeight: "72vh" }}>

          <SortableContext items={listas.map((l) => l.id)} strategy={horizontalListSortingStrategy}>
            {listas.map((lista) => (
              <ColunaLista
                key={lista.id}
                lista={lista}
                onAbrirCartao={setCartaoAberto}
                onAlterado={carregar}
                etiquetasExpandidas={etiquetasExpandidas}
                onAlternarEtiquetas={alternarEtiquetas}
              />
            ))}
          </SortableContext>

          {podeEditar && (
            <div className="w-72 shrink-0">
              {adicionandoLista ? (
                <div className="rounded-2xl border border-[var(--border-token)] bg-[var(--surface-2)] p-3 space-y-2">
                  <input
                    autoFocus
                    value={novaListaTitulo}
                    onChange={(e) => setNovaListaTitulo(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && criarLista()}
                    placeholder="Título da lista"
                    className="w-full rounded-lg border border-[var(--border-token)] bg-[var(--surface)] px-3 py-1.5 text-sm text-[var(--text)]"
                  />
                  <div className="flex items-center gap-2">
                    <button onClick={criarLista} className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition">
                      Adicionar lista
                    </button>
                    <button onClick={() => { setAdicionandoLista(false); setNovaListaTitulo(""); }} className="p-1.5">
                      <X size={16} className="text-[var(--text-faint)]" />
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  onClick={() => setAdicionandoLista(true)}
                  className="w-full flex items-center gap-1.5 px-4 py-3 rounded-2xl border border-dashed border-[var(--border-token)] hover:bg-[var(--surface-2)] text-sm font-semibold text-[var(--text-faint)] transition"
                >
                  <Plus size={16} /> Adicionar uma lista
                </button>
              )}
            </div>
          )}

        </div>

      </DndContext>

      {cartaoAberto && (
        <CartaoModal
          cartaoId={cartaoAberto}
          onClose={() => setCartaoAberto(null)}
          onAlterado={carregar}
        />
      )}

    </div>

  );

}
