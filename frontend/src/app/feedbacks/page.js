/* eslint-disable react-hooks/set-state-in-effect */

"use client";

import { useCallback, useEffect, useState } from "react";

import MainLayout from "../components/layout/MainLayout";

import { FeedbackService } from "@/services/feedback.service";

import PageHeader from "../components/ui/PageHeader";
import SearchInput from "../components/common/SearchInput";

import Page from "../components/ui/Page";
import PageContainer from "../components/ui/PageContainer";
import PageSection from "../components/ui/PageSection";
import FadeIn from "../components/ui/FadeIn";

import SemPermissao from "../components/ui/SemPermissao";

import FeedbackCard from "../components/feedbacks/FeedbackCard";

import { usePermissao } from "../../hooks/usePermissao";
import { normalizarBusca } from "../../utils/busca";

const ABAS = [
  { chave: "todos", rotulo: "Todos" },
  { chave: "NOVO", rotulo: "Novos" },
  { chave: "LIDO", rotulo: "Lidos" },
  { chave: "RESOLVIDO", rotulo: "Resolvidos" },
];

export default function FeedbacksPage() {

  const podeVisualizar = usePermissao("feedbacks.visualizar");

  const [feedbacks, setFeedbacks] = useState([]);
  const [carregado, setCarregado] = useState(false);
  const [abaSelecionada, setAbaSelecionada] = useState("todos");
  const [pesquisa, setPesquisa] = useState("");

  const carregar = useCallback(async () => {

    try {

      const resposta = await FeedbackService.listar();

      setFeedbacks(Array.isArray(resposta) ? resposta : resposta.data || []);

    } catch (err) {

      console.error("Erro ao carregar feedbacks:", err);

    } finally {

      setCarregado(true);

    }

  }, []);

  useEffect(() => {

    carregar();

  }, [carregar]);

  async function atualizarStatus(id, status) {

    try {

      await FeedbackService.atualizarStatus(id, status);

      await carregar();

    } catch (err) {

      alert(err.message || "Erro ao atualizar o feedback.");

    }

  }

  async function excluirFeedback(id, senhaConfirmacao) {

    await FeedbackService.excluir(id, senhaConfirmacao);

    await carregar();

  }

  const feedbacksFiltrados = feedbacks.filter((item) => {

    const texto = normalizarBusca(`
      ${item.categoria || ""}
      ${item.descricao || ""}
      ${item.kitnet?.numero || ""}
      ${item.kitnet?.nome || ""}
      ${item.nomeInformado || ""}
    `);

    if (pesquisa && !texto.includes(normalizarBusca(pesquisa))) {
      return false;
    }

    if (abaSelecionada === "todos") return true;

    return item.status === abaSelecionada;

  });

  if (!podeVisualizar) {
    return <SemPermissao />;
  }

  if (!carregado) {
    return (
      <MainLayout>
        <div className="py-32 text-center text-[var(--text-subtle)]">
          Carregando feedbacks...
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
              title="Feedbacks"
              subtitle="Feedbacks enviados pelos inquilinos via QR Code das kitnets."
              count={feedbacks.length}
              countLabel="feedback(s) recebido(s)"
            >

              <SearchInput
                placeholder="Pesquisar feedback..."
                value={pesquisa}
                onChange={(e) => setPesquisa(e.target.value)}
              />

            </PageHeader>

          </FadeIn>

          <FadeIn delay={0.15}>

            <PageSection spacing="lg">

              <div className="flex flex-wrap gap-2">

                {ABAS.map((aba) => (

                  <button
                    key={aba.chave}
                    onClick={() => setAbaSelecionada(aba.chave)}
                    className={`
                      rounded-full
                      px-5
                      py-2.5
                      text-sm
                      font-semibold
                      border
                      transition
                      ${
                        abaSelecionada === aba.chave
                          ? "bg-emerald-600 border-emerald-500 text-white"
                          : "bg-[var(--surface-2)] border-[var(--border-token)] text-[var(--text-muted)] hover:bg-[var(--surface-3)]"
                      }
                    `}
                  >
                    {aba.rotulo}
                  </button>

                ))}

              </div>

            </PageSection>

          </FadeIn>

          <FadeIn delay={0.20}>

            <PageSection spacing="xxl">

              <FeedbackCard
                feedbacks={feedbacksFiltrados}
                onAtualizarStatus={atualizarStatus}
                onExcluir={excluirFeedback}
              />

            </PageSection>

          </FadeIn>

        </PageContainer>

      </Page>

    </MainLayout>

  );

}
