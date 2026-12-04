"use client";

import MainLayout from "../components/layout/MainLayout";
import Page from "../components/ui/Page";
import PageContainer from "../components/ui/PageContainer";
import PageHeader from "../components/ui/PageHeader";
import PageSection from "../components/ui/PageSection";
import FadeIn from "../components/ui/FadeIn";
import SemPermissao from "../components/ui/SemPermissao";

import AgendaCard from "../components/agenda/AgendaCard";
import { usePermissao } from "../../hooks/usePermissao";

export default function AgendaPage() {

  const podeVisualizar = usePermissao("agenda.visualizar");

  if (!podeVisualizar) {
    return <SemPermissao />;
  }

  return (

    <MainLayout>

      <Page>

        <PageContainer>

          <FadeIn>

            <PageHeader
              title="Agenda"
              subtitle="Datas automáticas do sistema (contrato, cobrança, vistoria) + suas anotações."
            />

          </FadeIn>

          <FadeIn delay={0.10}>

            <PageSection spacing="xl">

              <AgendaCard />

            </PageSection>

          </FadeIn>

        </PageContainer>

      </Page>

    </MainLayout>

  );

}
