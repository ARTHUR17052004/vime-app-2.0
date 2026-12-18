"use client";

import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

import MainLayout from "../../components/layout/MainLayout";
import SemPermissao from "../../components/ui/SemPermissao";

import { SolicitacaoService } from "@/services/solicitacao.service";
import { AuditoriaService } from "@/services/auditoria.service";
import SolicitacaoChat from "../../components/solicitacoes/SolicitacaoChat";
import SolicitacaoItemModal from "../../components/solicitacoes/SolicitacaoItemModal";
import Badge from "../../components/ui/Badge";
import { usePermissao } from "../../../hooks/usePermissao";
import BotaoVoltar from "../../components/ui/BotaoVoltar";
import { socket } from "../../../services/socket";

// Mesma etiqueta usada na lista (ver SolicitacaoCard.jsx). Pendente/
// Aprovado/Finalizada/Atrasada, pedido do usuário em 10/12/2026.
const APROVACAO_CONFIG = {
  AGUARDANDO: { label: "Pendente", badge: "yellow" },
  APROVADA: { label: "Aprovado", badge: "blue" },
  REJEITADA: { label: "Rejeitada", badge: "red" },
};

function formatarData(data) {
  return data ? new Date(data).toLocaleString("pt-BR") : "-";
}

const ACAO_LABEL = {
  CRIAR: "Solicitação criada",
  ATUALIZAR: "Solicitação atualizada",
  EXCLUIR: "Solicitação excluída",
};

export default function DetalhesSolicitacaoPage() {

  const params = useParams();

  const podeVisualizar = usePermissao("solicitacoes.visualizar");
  const podeAprovar = usePermissao("solicitacoes.aprovar");
  const podeEditar = usePermissao("solicitacoes.editar");

  const [solicitacao, setSolicitacao] =
    useState(null);

  const [respondendoAprovacao, setRespondendoAprovacao] =
    useState(false);

  const [historico, setHistorico] =
    useState([]);

  const [carregando, setCarregando] =
    useState(true);

  const [erro, setErro] =
    useState("");

  useEffect(() => {

    async function carregar() {

      try {

        setCarregando(true);

        // Separado de propósito (ver mesma correção em vistorias/[id]) --
        // Auditoria exige permissão à parte (Diretoria não tem
        // "auditoria.visualizar"), então não pode estar no mesmo
        // Promise.all da Solicitação em si, senão um 403 ali jogava a
        // Solicitação inteira fora. Também NUNCA "resposta.data ||
        // resposta" aqui -- esse endpoint devolve a Solicitação crua
        // (sem embrulho), e Solicitacao tem campo PRÓPRIO chamado "data"
        // -- isso fazia a tela pegar só essa string de data e descartar o
        // objeto inteiro, deixando tudo em branco.
        const solicitacaoCarregada = await SolicitacaoService.buscar(params.id);

        setSolicitacao(solicitacaoCarregada);

        try {

          const respostaAuditoria = await AuditoriaService.listar();

          const listaAuditoria = Array.isArray(respostaAuditoria)
            ? respostaAuditoria
            : respostaAuditoria.data || [];

          setHistorico(
            listaAuditoria.filter(
              (item) =>
                item.modulo === "SOLICITACOES" &&
                item.registroId === params.id
            )
          );

        } catch (erroAuditoria) {

          console.error("Erro ao carregar histórico da solicitação:", erroAuditoria);

        }

      } catch (err) {

        console.error("Erro ao carregar solicitação:", err);

        setErro(
          err.message ||
          "Erro ao carregar solicitação."
        );

      } finally {

        setCarregando(false);

      }

    }

    carregar();

  }, [params.id]);

  // Status/produtos podem mudar sozinhos (zelador dando baixa num
  // produto, até em outro celular; aprovação por WhatsApp) sem
  // ninguém clicar em nada nesta tela -- recarrega só a solicitação
  // (sem o spinner de página inteira) quando isso acontecer (pedido
  // do usuário em 18/12/2026).
  useEffect(() => {

    function aoAtualizar(evento) {

      if (evento?.tipo !== "solicitacao") return;

      SolicitacaoService.buscar(params.id)
        .then(setSolicitacao)
        .catch((err) => console.error("Erro ao atualizar solicitação ao vivo:", err));

    }

    socket.on("dados:atualizados", aoAtualizar);

    return () => {
      socket.off("dados:atualizados", aoAtualizar);
    };

  }, [params.id]);

  const [itemAberto, setItemAberto] = useState(null);

  async function responderAprovacao(resposta) {

    setRespondendoAprovacao(true);

    try {

      const atualizada = await SolicitacaoService.responderAprovacao(params.id, resposta);

      setSolicitacao((prev) => ({
        ...prev,
        aprovacaoStatus: atualizada.aprovacaoStatus,
        aprovacaoEm: atualizada.aprovacaoEm,
        aprovacaoPor: atualizada.aprovacaoPor,
        status: atualizada.status,
      }));

    } catch (erro) {

      alert(erro.message || "Erro ao responder aprovação.");

    } finally {

      setRespondendoAprovacao(false);

    }

  }

  if (!podeVisualizar) {
    return <SemPermissao />;
  }

  if (carregando) {

    return (

      <MainLayout>

        <div className="py-32 text-center text-[var(--text-subtle)]">
          Carregando...
        </div>

      </MainLayout>

    );

  }

  if (erro || !solicitacao) {

    return (

      <MainLayout>

        <div className="bg-[var(--surface)] backdrop-blur-xl border border-[var(--border-token)] rounded-3xl p-10">

          <h1 className="text-3xl font-bold text-[var(--text)]">

            Solicitação não encontrada

          </h1>

          {erro && (
            <p className="text-red-400 mt-3">{erro}</p>
          )}

        </div>

      </MainLayout>

    );

  }

 return (

  <MainLayout>
<div className="mb-4">
<BotaoVoltar href="/solicitacoes" label="Voltar para Solicitações" />
</div>

    <div className="space-y-8">

      <div className="bg-[var(--surface)] backdrop-blur-xl border border-[var(--border-token)] rounded-3xl p-10">

        <h1 className="text-4xl font-bold text-[var(--text)]">

          {solicitacao.titulo}

        </h1>

        <p className="text-[var(--text-subtle)] mt-2">

          Visualização completa da solicitação

        </p>

      </div>

      <div className="bg-[var(--surface)] backdrop-blur-xl border border-[var(--border-token)] rounded-3xl p-8">

        <h2 className="text-2xl font-bold text-[var(--text)] mb-6">

          Dados Gerais

        </h2>

        <div className="grid md:grid-cols-3 gap-6">

          <div>

            <p className="text-[var(--text-subtle)]">
              Número
            </p>

            <h3 className="font-semibold text-[var(--text)]">
              {solicitacao.numero}
            </h3>

          </div>

          <div>

            <p className="text-[var(--text-subtle)]">
              Status
            </p>

            <h3 className="font-semibold text-emerald-400">
              {solicitacao.status}
            </h3>

          </div>

          <div>

            <p className="text-[var(--text-subtle)]">
              Aprovação
            </p>

            <div className="mt-1 flex items-center gap-2 flex-wrap">

              <Badge variant={(APROVACAO_CONFIG[solicitacao.aprovacaoStatus] || APROVACAO_CONFIG.AGUARDANDO).badge}>
                {(APROVACAO_CONFIG[solicitacao.aprovacaoStatus] || APROVACAO_CONFIG.AGUARDANDO).label}
              </Badge>

              {podeAprovar && solicitacao.aprovacaoStatus === "AGUARDANDO" && (

                <>
                  <button
                    disabled={respondendoAprovacao}
                    onClick={() => responderAprovacao("APROVADA")}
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
                    disabled={respondendoAprovacao}
                    onClick={() => responderAprovacao("REJEITADA")}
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
                </>

              )}

            </div>

          </div>

          <div>

            <p className="text-[var(--text-subtle)]">
              Data de abertura
            </p>

            <h3 className="font-semibold text-[var(--text)]">
              {solicitacao.data
                ? new Date(solicitacao.data).toLocaleDateString("pt-BR")
                : "-"}
            </h3>

          </div>

          <div>

            <p className="text-[var(--text-subtle)]">
              Prazo
            </p>

            <h3 className="font-semibold text-[var(--text)]">
              {solicitacao.prazo
                ? new Date(solicitacao.prazo).toLocaleDateString("pt-BR")
                : "-"}
            </h3>

          </div>

          <div>

            <p className="text-[var(--text-subtle)]">
              Criado por
            </p>

            <h3 className="font-semibold text-[var(--text)]">
              {solicitacao.criadoPorNome || "-"}
            </h3>

            {solicitacao.criadoPorPerfil && (
              <p className="text-[var(--text-faint)] text-sm mt-0.5">
                Perfil: {solicitacao.criadoPorPerfil}
              </p>
            )}

          </div>

          <div>

            <p className="text-[var(--text-subtle)]">
              Categoria
            </p>

            <h3 className="font-semibold text-[var(--text)]">
              {solicitacao.categoria || "-"}
            </h3>

          </div>

          <div>

            <p className="text-[var(--text-subtle)]">
              Fornecedor
            </p>

            <h3 className="font-semibold text-[var(--text)]">
              {solicitacao.fornecedor || "-"}
            </h3>

          </div>

          <div>

            <p className="text-[var(--text-subtle)]">
              Condição de Pagamento
            </p>

            <h3 className="font-semibold text-[var(--text)]">
              {solicitacao.condicaoPagamento || "-"}
            </h3>

          </div>

          <div>

            <p className="text-[var(--text-subtle)]">
              Valor
            </p>

            <h3 className="font-semibold text-[var(--text)]">
              {solicitacao.valor != null ? `R$ ${Number(solicitacao.valor).toFixed(2)}` : "-"}
            </h3>

          </div>

        </div>

      </div>

      {Array.isArray(solicitacao.itens) && solicitacao.itens.length > 0 && (

        <div className="bg-[var(--surface)] backdrop-blur-xl border border-[var(--border-token)] rounded-3xl p-8">

          <h2 className="text-2xl font-bold text-[var(--text)] mb-6">
            Produtos
          </h2>

          <div className="overflow-x-auto">

            <table className="w-full text-sm">

              <thead>
                <tr className="text-left text-[var(--text-faint)] uppercase text-xs tracking-wide border-b border-[var(--border-token)]">
                  <th className="py-2 pr-4">Produto</th>
                  <th className="py-2 pr-4">Qtde</th>
                  <th className="py-2 pr-4">Valor Unit. (R$)</th>
                  <th className="py-2 pr-4">Desconto (R$)</th>
                  <th className="py-2 pr-4">Total (R$)</th>
                  <th className="py-2 pr-4">Centro de Custo</th>
                  <th className="py-2 pr-4">Status</th>
                </tr>
              </thead>

              <tbody>
                {solicitacao.itens.map((item, index) => (
                  <tr
                    key={index}
                    onClick={podeEditar ? () => setItemAberto(index) : undefined}
                    className={`
                      border-b border-[var(--border-token)] last:border-0
                      ${podeEditar ? "cursor-pointer hover:bg-[var(--surface-2)] transition" : ""}
                    `}
                  >
                    <td className="py-3 pr-4 text-[var(--text)]">
                      {item.produto || item.descricao || "-"}
                      {item.produto && item.descricao && (
                        <p className="text-xs text-[var(--text-faint)] mt-0.5">{item.descricao}</p>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-[var(--text-muted)]">{item.quantidade}</td>
                    <td className="py-3 pr-4 text-[var(--text-muted)]">{Number(item.valorUnitario).toFixed(2)}</td>
                    <td className="py-3 pr-4 text-[var(--text-muted)]">{Number(item.valorDesconto || 0).toFixed(2)}</td>
                    <td className="py-3 pr-4 text-[var(--text)] font-semibold">{Number(item.valorTotal).toFixed(2)}</td>
                    <td className="py-3 pr-4 text-[var(--text-muted)]">{item.centroCustoNome || "-"}</td>
                    <td className="py-3 pr-4">
                      <Badge variant={item.concluido ? "emerald" : "yellow"}>
                        {item.concluido ? "Feito" : "Pendente"}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>

            </table>

          </div>

        </div>

      )}

      {Array.isArray(solicitacao.itens) && itemAberto !== null && (

        <SolicitacaoItemModal
          open={itemAberto !== null}
          onClose={() => setItemAberto(null)}
          solicitacaoId={solicitacao.id}
          index={itemAberto}
          item={solicitacao.itens[itemAberto]}
          onConcluido={(atualizada) =>
            setSolicitacao((prev) => ({
              ...prev,
              itens: atualizada.itens,
              status: atualizada.status,
            }))
          }
        />

      )}

      <div className="bg-[var(--surface)] backdrop-blur-xl border border-[var(--border-token)] rounded-3xl p-8">

        <h2 className="text-2xl font-bold text-[var(--text)] mb-4">
          Descrição
        </h2>

        <div className="bg-[var(--surface-2)] rounded-2xl p-6 text-[var(--text-1)]">

          {solicitacao.descricao ||
            "Nenhuma descrição cadastrada."}

        </div>

      </div>

      <div className="bg-[var(--surface)] backdrop-blur-xl border border-[var(--border-token)] rounded-3xl p-8">

        <h2 className="text-2xl font-bold text-[var(--text)] mb-4">
          Observações
        </h2>

        <div className="bg-[var(--surface-2)] rounded-2xl p-6 text-[var(--text-1)]">

          {solicitacao.observacoes ||
            "Nenhuma observação cadastrada."}

        </div>

      </div>

      <SolicitacaoChat
        solicitacaoId={solicitacao.id}
        statusAtual={solicitacao.status}
        onStatusAlterado={(novoStatus) =>
          setSolicitacao((prev) => ({
            ...prev,
            status: novoStatus,
          }))
        }
      />

      <div className="bg-[var(--surface)] backdrop-blur-xl border border-[var(--border-token)] rounded-3xl p-8">

        <h2 className="text-2xl font-bold text-[var(--text)] mb-6">
          Histórico
        </h2>

        <div className="space-y-4">

          {historico.length ? (

            historico.map((item) => (

              <div
                key={item.id}
                className="
                  border-l-4
                  border-green-700
                  bg-[var(--surface-2)]
                  rounded-r-2xl
                  p-5
                "
              >

                <div className="font-semibold text-[var(--text)]">
                  {ACAO_LABEL[item.acao] || item.acao}
                </div>

                <div className="text-sm text-[var(--text-subtle)] mt-2">
                  {formatarData(item.createdAt)}
                </div>

              </div>

            ))

          ) : (

            <div className="border border-[var(--border-token)] rounded-2xl p-5">

              <div className="text-[var(--text-muted)]">
                Nenhuma movimentação registrada.
              </div>

            </div>

          )}

        </div>

      </div>

    </div>

  </MainLayout>

);

}
