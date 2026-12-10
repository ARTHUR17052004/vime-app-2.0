"use client";

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { CheckCircle2, Circle, Clock, ListChecks } from "lucide-react";

export default function CartaoMini({ cartao, onAbrir, etiquetasExpandidas, onAlternarEtiquetas }) {

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: cartao.id,
    data: { tipo: "cartao", listaId: cartao.listaId },
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.4 : 1,
  };

  const totalItens = cartao.checklists.reduce((soma, c) => soma + c.itens.length, 0);
  const itensFeitos = cartao.checklists.reduce((soma, c) => soma + c.itens.filter((i) => i.concluido).length, 0);

  return (

    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onClick={() => onAbrir(cartao.id)}
      className="rounded-xl border border-[var(--border-token)] bg-[var(--surface-2)] p-3 cursor-pointer hover:border-emerald-500/30 transition"
    >

      {cartao.etiquetas.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-2">
          {cartao.etiquetas.map((e) =>
            etiquetasExpandidas ? (
              <span
                key={e.id}
                onClick={(ev) => { ev.stopPropagation(); onAlternarEtiquetas?.(); }}
                className="rounded-md px-2 py-0.5 text-[11px] font-semibold text-white"
                style={{ backgroundColor: e.cor }}
              >
                {e.nome}
              </span>
            ) : (
              <span
                key={e.id}
                onClick={(ev) => { ev.stopPropagation(); onAlternarEtiquetas?.(); }}
                className="h-1.5 w-8 rounded-full"
                style={{ backgroundColor: e.cor }}
              />
            )
          )}
        </div>
      )}

      <div className="flex items-start gap-2">
        {cartao.concluido ? (
          <CheckCircle2 size={15} className="text-emerald-400 shrink-0 mt-0.5" />
        ) : (
          <Circle size={15} className="text-[var(--text-faint)] shrink-0 mt-0.5" />
        )}
        <p className="text-sm text-[var(--text)] leading-snug">{cartao.titulo}</p>
      </div>

      {(cartao.dataEntrega || totalItens > 0) && (
        <div className="flex items-center gap-3 mt-2 ml-5">

          {cartao.dataEntrega && (
            <span className="flex items-center gap-1 text-[11px] text-[var(--text-faint)]">
              <Clock size={11} />
              {new Date(cartao.dataEntrega).toLocaleDateString("pt-BR")}
            </span>
          )}

          {totalItens > 0 && (
            <span className="flex items-center gap-1 text-[11px] text-[var(--text-faint)]">
              <ListChecks size={11} />
              {itensFeitos}/{totalItens}
            </span>
          )}

        </div>
      )}

    </div>

  );

}
