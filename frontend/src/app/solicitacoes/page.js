/* eslint-disable react-hooks/set-state-in-effect */

"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Settings } from "lucide-react";

import MainLayout from "../components/layout/MainLayout";

import { SolicitacaoService } from "@/services/solicitacao.service";


import PageHeader from "../components/ui/PageHeader";
import SearchInput from "../components/common/SearchInput";

import SolicitacaoTabs from "../components/solicitacoes/SolicitacaoTabs";
import SolicitacaoCardList from "../components/solicitacoes/SolicitacaoCardList";

import Page from "../components/ui/Page";
import PageContainer from "../components/ui/PageContainer";
import PageSection from "../components/ui/PageSection";
import FadeIn from "../components/ui/FadeIn";

import Button from "../components/ui/Button";
import SemPermissao from "../components/ui/SemPermissao";

import SolicitacaoModal from "../components/solicitacoes/SolicitacaoModal";
import SolicitacaoForm from "../components/solicitacoes/SolicitacaoForm";
import SolicitacaoRelatorios from "../components/solicitacoes/SolicitacaoRelatorios";
import SolicitacaoConfigAprovadorModal from "../components/solicitacoes/SolicitacaoConfigAprovadorModal";

import { usePermissao } from "../../hooks/usePermissao";
import { normalizarBusca } from "../../utils/busca";
import { socket } from "../../services/socket";

export default function SolicitacoesPage() {
  return (
    <Suspense fallback={null}>
      <SolicitacoesPageConteudo />
    </Suspense>
  );
}

// useSearchParams() (lido aqui pra pré-aplicar a aba que vem do VIME
// Insights) só funciona dentro de um Suspense -- sem isso o build de
// produção do Next recusa gerar a página.
function SolicitacoesPageConteudo() {

  const podeVisualizar = usePermissao("solicitacoes.visualizar");
  const podeCriar = usePermissao("solicitacoes.criar");
  const podeConfigurar = usePermissao("solicitacoes.configurar");

  const [modalOpen, setModalOpen] =
    useState(false);

  const [configAprovadorOpen, setConfigAprovadorOpen] =
    useState(false);

  const [solicitacoes, setSolicitacoes] =
    useState([]);

  const [solicitacaoEditando, setSolicitacaoEditando] =
    useState(null);

  const [carregado, setCarregado] =
    useState(false);

  const [abaSelecionada, setAbaSelecionada] =
    useState("todas");

  const [pesquisa, setPesquisa] =
    useState("");

  const searchParams = useSearchParams();

  useEffect(() => {

    const aba = searchParams.get("aba");
    if (aba) setAbaSelecionada(aba);

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const carregar = useCallback(async () => {

    try {

      const resposta = await SolicitacaoService.listar();

      setSolicitacoes(
        Array.isArray(resposta) ? resposta : resposta.data || []
      );

    } catch (err) {

      console.error("Erro ao carregar solicitações:", err);

    } finally {

      setCarregado(true);

    }

  }, []);

  useEffect(() => {

    carregar();

  }, [carregar]);

  // Status pode mudar sozinho (aprovação por WhatsApp, zelador dando
  // baixa num produto em outro celular...) sem ninguém clicar em nada
  // nesta tela -- sem isso, só aparecia atualizado depois de dar F5
  // (pedido do usuário em 18/12/2026).
  useEffect(() => {

    function aoAtualizar(evento) {
      if (evento?.tipo === "solicitacao") {
        carregar();
      }
    }

    socket.on("dados:atualizados", aoAtualizar);

    return () => {
      socket.off("dados:atualizados", aoAtualizar);
    };

  }, [carregar]);

  async function salvarSolicitacao(
    dados
  ) {

    // Categoria/Valor/Residencial/Kitnet/Centro de Custo ficaram de fora
    // dessa lista desde que o formulário só tinha Número/Título/
    // Descrição/Prazo/Observações -- nunca foi atualizada quando esses
    // campos foram adicionados depois (10, 15 e 18/12/2026), então
    // preencher qualquer um deles no formulário não tinha efeito nenhum
    // (silenciosamente descartado aqui). Bug achado em 18/12/2026.
    const payload = {
      numero: dados.numero,
      titulo: dados.titulo,
      descricao: dados.descricao,
      prazo: dados.prazo || null,
      categoria: dados.categoria || null,
      fornecedor: dados.fornecedor || null,
      condicaoPagamento: dados.condicaoPagamento || null,
      itens: dados.itens || null,
      valor: dados.valor,
      unidadeId: dados.unidadeId,
      kitnetId: dados.kitnetId,
    };

    try {

      if (solicitacaoEditando) {

        await SolicitacaoService.atualizar(
          solicitacaoEditando.id,
          payload
        );

      } else {

        const solicitacaoCriada = await SolicitacaoService.criar(payload);

        if (dados.anexo) {

          await SolicitacaoService.enviarMensagem(
            solicitacaoCriada.id,
            {
              texto: null,
              anexoNome: dados.anexo.nome,
              anexoTipo: dados.anexo.tipo,
              anexoDados: dados.anexo.dados,
            }
          );

        }

      }

      await carregar();

      setSolicitacaoEditando(null);

      setModalOpen(false);

    } catch (err) {

      alert(err.message || "Erro ao salvar solicitação.");

    }

  }

  function editarSolicitacao(
    solicitacao
  ) {

    setSolicitacaoEditando(
      solicitacao
    );

    setModalOpen(true);

  }

  async function excluirSolicitacao(
    id
  ) {

    const confirmar =
      window.confirm(
        "Deseja excluir esta solicitação?"
      );

    if (!confirmar)
      return;

    try {

      await SolicitacaoService.excluir(id);

      await carregar();

    } catch (err) {

      alert(err.message || "Erro ao excluir solicitação.");

    }

  }

  function novaSolicitacao() {

    setSolicitacaoEditando(
      null
    );

    setModalOpen(true);

  } const solicitacoesFiltradas = solicitacoes.filter((item) => {

    const texto = normalizarBusca(`
      ${item.numero || ""}
      ${item.titulo || ""}
      ${item.descricao || ""}
      ${item.observacoes || ""}
      ${item.responsavel || ""}
    `);

    if (
      pesquisa &&
      !texto.includes(
        normalizarBusca(pesquisa)
      )
    ) {
      return false;
    }

    switch (abaSelecionada) {

      case "abertas":
        return !["ATENDIDA", "FINALIZADA", "REJEITADA"].includes(item.status);

      case "solicitadas":
        return item.status === "SOLICITADA";

      case "cotacao":
        return item.status === "EM COTAÇÃO";

      case "compra":
        return item.status === "AGUARDANDO COMPRA";

      case "atendidas":
        return item.status === "ATENDIDA";

      case "finalizadas":
        return item.status === "FINALIZADA";

      case "rejeitadas":
        return item.status === "REJEITADA";

      default:
        return true;

    }

  });

  if (!podeVisualizar) {
    return <SemPermissao />;
  }

  if (!carregado) {
    return (
      <MainLayout>
        <div className="py-32 text-center text-[var(--text-subtle)]">
          Carregando solicitações...
        </div>
      </MainLayout>
    );
  }

   return (

  <MainLayout>

    <Page>

      <PageContainer>

        <FadeIn>

          <PageHeader
            title="Solicitações"
            subtitle="Gerencie todas as solicitações cadastradas."
            count={solicitacoes.length}
            countLabel="solicitação(ões) cadastrada(s)"
            actions={
              <>

                {podeConfigurar && (
                  <Button
                    variant="secondary"
                    leftIcon={<Settings size={16} />}
                    onClick={() => setConfigAprovadorOpen(true)}
                  >
                    Aprovação por WhatsApp
                  </Button>
                )}

                {podeCriar && (
                  <Button onClick={novaSolicitacao}>
                    + Nova Solicitação
                  </Button>
                )}

              </>
            }
          >

            <SearchInput
              placeholder="Pesquisar solicitação..."
              value={pesquisa}
              onChange={(e) =>
                setPesquisa(e.target.value)
              }
            />

          </PageHeader>

        </FadeIn>

        <FadeIn delay={0.15}>

          <PageSection spacing="lg">

            <SolicitacaoTabs
              abaSelecionada={abaSelecionada}
              setAbaSelecionada={setAbaSelecionada}
            />

          </PageSection>

        </FadeIn>

        <FadeIn delay={0.20}>

          <PageSection spacing="xxl">

            <SolicitacaoCardList
              solicitacoes={solicitacoesFiltradas}
              onEdit={editarSolicitacao}
              onDelete={excluirSolicitacao}
              onAtualizado={carregar}
            />

          </PageSection>

        </FadeIn>

        <FadeIn delay={0.30}>

          <PageSection spacing="xxl">

            <SolicitacaoRelatorios
              solicitacoes={solicitacoes}
            />

          </PageSection>

        </FadeIn>

        <SolicitacaoModal
          isOpen={modalOpen}
          onClose={() => {
            setModalOpen(false);
            setSolicitacaoEditando(null);
          }}
          title={
            solicitacaoEditando
              ? "Editar Solicitação"
              : "Nova Solicitação"
          }
        >

          <SolicitacaoForm
            onSave={salvarSolicitacao}
            solicitacaoEditando={solicitacaoEditando}
            onCancelar={() => {
              setModalOpen(false);
              setSolicitacaoEditando(null);
            }}
          />

        </SolicitacaoModal>

        <SolicitacaoConfigAprovadorModal
          isOpen={configAprovadorOpen}
          onClose={() => setConfigAprovadorOpen(false)}
        />

      </PageContainer>

    </Page>

  </MainLayout>

);

}