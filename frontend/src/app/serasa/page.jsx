"use client";

import { useCallback, useEffect, useState } from "react";

import MainLayout from "../components/layout/MainLayout";
import Page from "../components/ui/Page";
import PageContainer from "../components/ui/PageContainer";
import PageHeader from "../components/ui/PageHeader";
import PageSection from "../components/ui/PageSection";
import FadeIn from "../components/ui/FadeIn";
import SemPermissao from "../components/ui/SemPermissao";

import SerasaConfigCard from "../components/serasa/SerasaConfigCard";
import SerasaCandidatosCard from "../components/serasa/SerasaCandidatosCard";
import SerasaHistoricoCard from "../components/serasa/SerasaHistoricoCard";

import { SerasaService } from "../../services/serasa.service";
import { usePermissao } from "../../hooks/usePermissao";

export default function SerasaPage() {

  const podeVisualizar = usePermissao("serasa.visualizar");

  const [config, setConfig] = useState(null);

  const carregarConfig = useCallback(async () => {
    const resposta = await SerasaService.obterConfiguracao();
    setConfig(resposta.data || {});
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (podeVisualizar) carregarConfig();
  }, [podeVisualizar, carregarConfig]);

  if (!podeVisualizar) {
    return <SemPermissao />;
  }

  return (

    <MainLayout>

      <Page>

        <PageContainer>

          <FadeIn>

            <PageHeader
              title="Serasa"
              subtitle="Negativação de inquilinos inadimplentes -- configuração e histórico de envios."
            />

          </FadeIn>

          <FadeIn delay={0.10}>

            <PageSection spacing="xl">

              <SerasaConfigCard dados={config} onAtualizar={carregarConfig} />

            </PageSection>

          </FadeIn>

          <FadeIn delay={0.20}>

            <PageSection spacing="xl">

              <SerasaCandidatosCard />

            </PageSection>

          </FadeIn>

          <FadeIn delay={0.30}>

            <PageSection spacing="xl">

              <SerasaHistoricoCard />

            </PageSection>

          </FadeIn>

        </PageContainer>

      </Page>

    </MainLayout>

  );

}
