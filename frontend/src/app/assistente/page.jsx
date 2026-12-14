"use client";

import { Terminal } from "lucide-react";

import MainLayout from "../components/layout/MainLayout";
import FadeIn from "../components/ui/FadeIn";
import Page from "../components/ui/Page";
import PageContainer from "../components/ui/PageContainer";
import SemPermissao from "../components/ui/SemPermissao";
import AssistenteTecnicoChat from "../components/assistente/AssistenteTecnicoChat";

import { usePermissao } from "../../hooks/usePermissao";
import { useIsMobile } from "../../hooks/useIsMobile";

export default function AssistenteTecnicoPage() {

  const podeUsar = usePermissao("assistenteVime.usar");
  const isMobile = useIsMobile();

  if (!podeUsar) {
    return (
      <MainLayout>
        <SemPermissao />
      </MainLayout>
    );
  }

  return (

    <MainLayout>

      <Page>

        <PageContainer>

          {!isMobile && (
            <FadeIn>
              <div className="flex items-center gap-3 mb-6">

                <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/20 flex items-center justify-center">
                  <Terminal size={24} className="text-emerald-400" />
                </div>

                <div>
                  <h1 className="text-2xl font-bold">Assistente Técnico</h1>
                  <p className="text-sm text-[var(--text-muted)]">Lê o código-fonte e consulta o banco em tempo real pra investigar dúvidas e comportamentos do sistema.</p>
                </div>

              </div>
            </FadeIn>
          )}

          <FadeIn delay={0.1}>
            <AssistenteTecnicoChat />
          </FadeIn>

        </PageContainer>

      </Page>

    </MainLayout>

  );

}
