"use client";

import { useMemo, useState } from "react";

import MainLayout from "../components/layout/MainLayout";

import Page from "../components/ui/Page";
import PageContainer from "../components/ui/PageContainer";
import RelatorioStats from "../components/relatorios/RelatorioStats";
import RelatorioFilters from "../components/relatorios/RelatorioFilters";
import RelatorioCards from "../components/relatorios/RelatorioCards";
import RelatorioComparativo from "../components/relatorios/RelatorioComparativo";
import RelatorioFechamentoVime from "../components/relatorios/RelatorioFechamentoVime";
import RelatorioNaoConformidades from "../components/relatorios/RelatorioNaoConformidades";
import RelatorioEnvio from "../components/relatorios/RelatorioEnvio";
import FadeIn from "../components/ui/FadeIn";
import PageHeader from "../components/ui/PageHeader";
import PageSection from "../components/ui/PageSection";
import SemPermissao from "../components/ui/SemPermissao";

import { usePermissao } from "../../hooks/usePermissao";

export default function RelatoriosPage() {

  const podeVisualizar = usePermissao("relatorios.visualizar");
  const podeExportar = usePermissao("relatorios.exportar");
  const podeEnviar = usePermissao("relatorios.enviar");
  const podeCancelarEnvio = usePermissao("relatorios.cancelarEnvio");
  const podeVerNaoConformidades = usePermissao("relatorios.naoConformidades");

  const [pesquisa, setPesquisa] =
    useState("");

  const modulos = useMemo(
      () => [
        "Residências",
        "Kitnets",
        "Locadores",
        "Inquilinos",
        "Contratos",
        "Solicitações",
        "Vistorias",
        "Financeiro",
      ],
      []
    );
  const resultados =
    useMemo(() => {

      return modulos.filter(

        (item) =>

          item
            .toLowerCase()
            .includes(
              pesquisa.toLowerCase()
            )

      );

    }, [modulos, pesquisa]);

  if (!podeVisualizar) {
    return <SemPermissao />;
  }

 return (

  <MainLayout>

    <Page>

      <PageContainer>

        <FadeIn>

          <PageHeader
            title="Relatórios"
            subtitle="Visualize e exporte relatórios do sistema."
            count={modulos.length}
            countLabel="módulo(s) disponível(is)"
          >

            <RelatorioFilters
              value={pesquisa}
              onChange={(e) =>
                setPesquisa(e.target.value)
              }
            />

          </PageHeader>

        </FadeIn>

        <FadeIn delay={0.10}>

          <PageSection spacing="xl">

            <RelatorioStats />

          </PageSection>

        </FadeIn>

        {pesquisa && (

          <FadeIn delay={0.15}>

            <PageSection spacing="lg">

              <div className="rounded-[22px] border border-[var(--border-token)] bg-[var(--surface)] backdrop-blur-xl p-6">

                <h2 className="text-xl font-bold text-[var(--text)] mb-5">

                  Resultado da Pesquisa

                </h2>

                <div className="flex flex-wrap gap-3">

                  {resultados.length > 0 ? (

                    resultados.map((item) => (

                      <span
                        key={item}
                        className="
                          rounded-full
                          border
                          border-emerald-500/20
                          bg-emerald-500/10
                          px-4
                          py-2
                          text-sm
                          font-semibold
                          text-emerald-300
                        "
                      >
                        {item}
                      </span>

                    ))

                  ) : (

                    <span className="text-[var(--text-subtle)]">

                      Nenhum módulo encontrado.

                    </span>

                  )}

                </div>

              </div>

            </PageSection>

          </FadeIn>

        )}

        <FadeIn delay={0.20}>

          <PageSection spacing="xxl">

            <RelatorioCards podeExportar={podeExportar} />

          </PageSection>

        </FadeIn>

        <FadeIn delay={0.25}>

          <PageSection spacing="xxl">

            <RelatorioComparativo podeExportar={podeExportar} />

          </PageSection>

        </FadeIn>

        <FadeIn delay={0.28}>

          <PageSection spacing="xxl">

            <RelatorioFechamentoVime podeExportar={podeExportar} />

          </PageSection>

        </FadeIn>

        {podeVerNaoConformidades && (

          <FadeIn delay={0.30}>

            <PageSection spacing="xxl">

              <RelatorioNaoConformidades podeExportar={podeExportar} />

            </PageSection>

          </FadeIn>

        )}

        <FadeIn delay={0.32}>

          <PageSection spacing="xxl">

            <RelatorioEnvio podeEnviar={podeEnviar} podeCancelar={podeCancelarEnvio} />

          </PageSection>

        </FadeIn>

      </PageContainer>

    </Page>

  </MainLayout>

);
}