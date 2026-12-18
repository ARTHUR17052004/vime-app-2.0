"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  MoreVertical,
  Eye,
  Pencil,
  Trash2,
  MessageSquare,
  Tag,
} from "lucide-react";

import Badge from "../ui/Badge";
import ActionMenu from "../ui/ActionMenu";
import SolicitacaoRespostaRapidaModal from "./SolicitacaoRespostaRapidaModal";
import PrazoSolicitacao from "./PrazoSolicitacao";
import { usePermissao } from "@/hooks/usePermissao";
import { SolicitacaoService } from "@/services/solicitacao.service";

// Mesma etiqueta pros 3 estados de aprovação, usada aqui (lista) e no
// detalhe da solicitação (solicitacoes/[id]/page.js) -- ver
// solicitacaoService.js no backend (responderAprovacao/criar).
// Pendente/Aprovado/Finalizada/Atrasada (pedido do usuário em
// 10/12/2026): Pendente = amarelo (AGUARDANDO), Aprovado = azul
// (APROVADA), Finalizada = verde (ver STATUS_CONFIG.ATENDIDA, já era
// emerald) e Atrasada = selo vermelho à parte, por cima de qualquer um
// desses (ver PrazoSolicitacao.jsx/SeloPrazo.jsx, que já faz isso pelo
// prazo vencido -- não mexe aqui).
const APROVACAO_CONFIG = {
  AGUARDANDO: { label: "Pendente", badge: "yellow" },
  APROVADA: { label: "Aprovado", badge: "blue" },
  REJEITADA: { label: "Rejeitada", badge: "red" },
};

const STATUS_CONFIG = {
  SOLICITADA: {
    badge: "gray",
    borda: "border-[var(--border-token)]",
  },
  "EM COTAÇÃO": {
    badge: "yellow",
    borda: "border-yellow-500/40",
  },
  "AGUARDANDO COMPRA": {
    badge: "blue",
    borda: "border-sky-500/40",
  },
  ATENDIDA: {
    badge: "emerald",
    borda: "border-emerald-500/40",
  },
  // Pedido do usuário em 18/12/2026: além de "Atendida" (comprada), o
  // zelador dá baixa produto por produto com foto/vídeo até todos
  // ficarem feitos -- aí sim a solicitação vira "Finalizada" sozinha
  // (ver concluirItem em solicitacaoService.js). Cor própria (roxo) pra
  // não confundir com "Atendida".
  FINALIZADA: {
    badge: "purple",
    borda: "border-purple-500/40",
  },
  REJEITADA: {
    badge: "red",
    borda: "border-red-500/40",
  },
};

export default function SolicitacaoCard({
  solicitacoes,
  onEdit,
  onDelete,
  onAtualizado,
}) {

  const router = useRouter();

  const podeClassificar = usePermissao("solicitacoes.classificar");
  const podeEditar = usePermissao("solicitacoes.editar");
  const podeExcluir = usePermissao("solicitacoes.excluir");
  const podeAprovar = usePermissao("solicitacoes.aprovar");

  const [menuAberto, setMenuAberto] = useState(null);

  const [posicaoMenu, setPosicaoMenu] = useState({ top: 0, left: 0 });

  const [respondendo, setRespondendo] = useState(null);

  const [respondendoAprovacao, setRespondendoAprovacao] = useState(null);

  async function responderAprovacao(id, resposta) {

    setRespondendoAprovacao(id);

    try {
      await SolicitacaoService.responderAprovacao(id, resposta);
      onAtualizado?.();
    } catch (erro) {
      alert(erro.message || "Erro ao responder aprovação.");
    } finally {
      setRespondendoAprovacao(null);
    }

  }

  function abrirMenu(e, id) {

    const rect = e.currentTarget.getBoundingClientRect();

    const larguraMenu = 200;

    let left = rect.right - larguraMenu;
    let top = rect.bottom + 8;

    if (left + larguraMenu > window.innerWidth - 16) {
      left = window.innerWidth - larguraMenu - 16;
    }

    if (left < 16) left = 16;

    setPosicaoMenu({ top, left });

    setMenuAberto(id);

  }

  if (solicitacoes.length === 0) {
    return (
      <div
        className="
          rounded-3xl
          border
          border-[var(--border-token)]
          bg-[var(--surface)]
          backdrop-blur-xl
          p-10
          text-center
        "
      >
        <p className="text-[var(--text-subtle)]">
          Nenhuma solicitação encontrada.
        </p>
      </div>
    );
  }

  return (

    <div className="space-y-4">

      {solicitacoes.map((item) => {

        const config = STATUS_CONFIG[item.status] || STATUS_CONFIG.SOLICITADA;

        return (

          <div
            key={item.id}
            className={`
              rounded-2xl
              border
              ${config.borda}
              bg-[var(--surface)]
              backdrop-blur-xl
              p-6
              transition-all
              duration-300
              hover:-translate-y-0.5
            `}
          >

            <div className="flex items-start justify-between gap-6 flex-wrap">

              <div className="flex-1 min-w-[280px] grid sm:grid-cols-2 xl:grid-cols-5 gap-5">

                <div>
                  <p className="text-xs text-[var(--text-faint)] uppercase tracking-wide">
                    Data
                  </p>
                  <p className="text-[var(--text)] mt-1 text-sm">
                    {item.data
                      ? new Date(item.data).toLocaleDateString("pt-BR")
                      : "-"}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-[var(--text-faint)] uppercase tracking-wide">
                    {item.numero}
                  </p>
                  <p className="text-[var(--text)] font-semibold mt-1">
                    {item.titulo}
                  </p>
                  {(item.unidade || item.kitnet) && (
                    <p className="text-[var(--text-faint)] text-xs mt-0.5">
                      🏢 {item.unidade?.nome || "-"}
                      {item.kitnet && ` · ${item.kitnet.nome || `Kitnet ${item.kitnet.numero}`}`}
                    </p>
                  )}
                  {item.valor != null && (
                    <p className="text-emerald-400 text-sm font-semibold mt-0.5">
                      R$ {Number(item.valor).toFixed(2)}
                    </p>
                  )}
                </div>

                <div>
                  <p className="text-xs text-[var(--text-faint)] uppercase tracking-wide">
                    Criado por
                  </p>
                  <p className="text-[var(--text)] mt-1 text-sm">
                    {item.criadoPorNome || "-"}
                  </p>
                  {item.criadoPorPerfil && (
                    <p className="text-[var(--text-faint)] text-xs mt-0.5">
                      {item.criadoPorPerfil}
                    </p>
                  )}
                </div>

                <div className="xl:col-span-1">
                  <p className="text-xs text-[var(--text-faint)] uppercase tracking-wide">
                    Descrição
                  </p>
                  <p className="text-[var(--text-muted)] mt-1 text-sm line-clamp-2">
                    {item.descricao || "Sem descrição."}
                  </p>
                </div>

                <div className="flex items-center gap-3 flex-wrap">

                  <Badge variant={config.badge}>
                    {item.status}
                  </Badge>

                  {item.categoria && (
                    <Badge variant="gray">
                      {item.categoria}
                    </Badge>
                  )}

                  {(() => {
                    const aprovacao = APROVACAO_CONFIG[item.aprovacaoStatus] || APROVACAO_CONFIG.AGUARDANDO;
                    return (
                      <Badge variant={aprovacao.badge}>
                        {aprovacao.label}
                      </Badge>
                    );
                  })()}

                  <PrazoSolicitacao solicitacao={item} />

                  {podeAprovar && item.aprovacaoStatus === "AGUARDANDO" && (

                    <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>

                      <button
                        disabled={respondendoAprovacao === item.id}
                        onClick={() => responderAprovacao(item.id, "APROVADA")}
                        className="
                          px-3
                          py-1.5
                          rounded-lg
                          text-xs
                          font-semibold
                          bg-emerald-500/10
                          border
                          border-emerald-500/30
                          text-emerald-400
                          hover:bg-emerald-500/20
                          transition
                          disabled:opacity-50
                        "
                      >
                        Aprovar
                      </button>

                      <button
                        disabled={respondendoAprovacao === item.id}
                        onClick={() => responderAprovacao(item.id, "REJEITADA")}
                        className="
                          px-3
                          py-1.5
                          rounded-lg
                          text-xs
                          font-semibold
                          bg-red-500/10
                          border
                          border-red-500/30
                          text-red-400
                          hover:bg-red-500/20
                          transition
                          disabled:opacity-50
                        "
                      >
                        Rejeitar
                      </button>

                    </div>

                  )}

                </div>

              </div>

              <button
                onClick={(e) => {

                  e.stopPropagation();

                  if (menuAberto === item.id) {
                    setMenuAberto(null);
                    return;
                  }

                  abrirMenu(e, item.id);

                }}
                className="
                  w-10
                  h-10
                  rounded-xl
                  bg-[var(--surface-2)]
                  hover:bg-[var(--surface-3)]
                  flex
                  items-center
                  justify-center
                  transition
                  shrink-0
                "
              >
                <MoreVertical size={18} className="text-[var(--text-muted)]" />
              </button>

              <ActionMenu
                open={menuAberto === item.id}
                position={posicaoMenu}
                onClose={() => setMenuAberto(null)}
              >

                <button
                  onClick={() => {
                    setMenuAberto(null);
                    router.push(`/solicitacoes/${item.id}`);
                  }}
                  className="
                    w-full
                    flex
                    items-center
                    gap-3
                    px-5
                    py-3
                    text-[var(--text-muted)]
                    hover:bg-[var(--surface-2)]
                    transition
                  "
                >
                  <Eye size={17} />
                  Visualizar
                </button>

                <button
                  onClick={() => {
                    setMenuAberto(null);
                    setRespondendo(item);
                  }}
                  className="
                    w-full
                    flex
                    items-center
                    gap-3
                    px-5
                    py-3
                    text-blue-400
                    hover:bg-blue-500/10
                    transition
                  "
                >
                  <MessageSquare size={17} />
                  Responder
                </button>

                {podeClassificar && (

                  <button
                    onClick={() => {
                      setMenuAberto(null);
                      setRespondendo(item);
                    }}
                    className="
                      w-full
                      flex
                      items-center
                      gap-3
                      px-5
                      py-3
                      text-sky-400
                      hover:bg-sky-500/10
                      transition
                    "
                  >
                    <Tag size={17} />
                    Classificar
                  </button>

                )}

                {podeEditar && (
                  <button
                    onClick={() => {
                      setMenuAberto(null);
                      onEdit(item);
                    }}
                    className="
                      w-full
                      flex
                      items-center
                      gap-3
                      px-5
                      py-3
                      text-yellow-400
                      hover:bg-yellow-500/10
                      transition
                    "
                  >
                    <Pencil size={17} />
                    Editar
                  </button>
                )}

                {podeExcluir && (
                  <button
                    onClick={() => {
                      setMenuAberto(null);
                      onDelete(item.id);
                    }}
                    className="
                      w-full
                      flex
                      items-center
                      gap-3
                      px-5
                      py-3
                      text-red-400
                      hover:bg-red-500/10
                      transition
                    "
                  >
                    <Trash2 size={17} />
                    Excluir
                  </button>
                )}

              </ActionMenu>

            </div>

          </div>

        );

      })}

      <SolicitacaoRespostaRapidaModal
        solicitacao={respondendo}
        onClose={() => setRespondendo(null)}
        onAtualizado={() => onAtualizado?.()}
      />

    </div>

  );

}
