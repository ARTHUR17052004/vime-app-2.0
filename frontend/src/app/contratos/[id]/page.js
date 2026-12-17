"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";

import MainLayout from "../../components/layout/MainLayout";
import ContratoHistoricoFinanceiro from "../../components/contratos/ContratoHistoricoFinanceiro";
import ContratoHistoricoEventos from "../../components/contratos/ContratoHistoricoEventos";
import ContratoFinanceiroResumo from "../../components/contratos/ContratoFinanceiroResumo";
import ContratoHistoricoCard from "../../components/contratos/ContratoHistoricoCard";
import ContratoDetalheMobile from "../../components/contratos/mobile/ContratoDetalheMobile";
import SemPermissao from "../../components/ui/SemPermissao";

import { ContratoService } from "@/services/contratos.service";
import { usePermissao } from "../../../hooks/usePermissao";
import { useIsMobile } from "../../../hooks/useIsMobile";
import BotaoVoltar from "../../components/ui/BotaoVoltar";

export default function DetalhesContratoPage() {
  const params = useParams();

  const podeVisualizar = usePermissao("contratos.visualizar");
  const isMobile = useIsMobile();

  const [contrato, setContrato] =
    useState(null);

  const [carregando, setCarregando] =
    useState(true);

  useEffect(() => {

    async function carregar() {

      try {

        const resposta = await ContratoService.buscar(params.id);

        setContrato(resposta.data || resposta);

      } catch (err) {

        console.error("Erro ao carregar contrato:", err);

      } finally {

        setCarregando(false);

      }

    }

    carregar();

  }, [params.id]);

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

  if (!contrato) {
    return (
      <MainLayout>
        <div className="bg-[var(--surface)] backdrop-blur-xl border border-[var(--border-token)] text-[var(--text-1)] rounded-3xl p-10">
          Contrato não encontrado.
        </div>
      </MainLayout>
    );
  }

  if (isMobile) {
    return (
      <MainLayout>
        <div className="mb-4">
          <BotaoVoltar href="/contratos" label="Voltar para Contratos" />
        </div>

        <ContratoDetalheMobile contrato={contrato} />
      </MainLayout>
    );
  }

  return (
  <MainLayout>
<div className="mb-4">
<BotaoVoltar href="/contratos" label="Voltar para Contratos" />
</div>

    <div className="space-y-8">

      <ContratoFinanceiroResumo
        contrato={contrato}
      />

      <div className="bg-[var(--surface)] backdrop-blur-xl border border-[var(--border-token)] rounded-3xl p-10">

        <h1 className="text-4xl font-bold text-[var(--text)]">
          Contrato
        </h1>

        <p className="text-[var(--text-subtle)] mb-10">
          Detalhes do contrato
        </p>

        <div className="grid md:grid-cols-2 gap-8">

          <div>
            <p className="text-[var(--text-subtle)]">
              Inquilino
            </p>

            <h2 className="font-bold text-2xl text-[var(--text)]">
              {contrato.inquilino?.nome || contrato.inquilinoNome}
            </h2>
          </div>

          <div>
            <p className="text-[var(--text-subtle)]">
              Residência
            </p>

            <h2 className="font-bold text-2xl text-[var(--text)]">
              {contrato.unidade?.nome || contrato.unidadeNome}
            </h2>
          </div>

          <div>
            <p className="text-[var(--text-subtle)]">
              Kitnet
            </p>

            <h2 className="font-bold text-2xl text-[var(--text)]">
              {contrato.kitnet?.nome || contrato.kitnetNome}
            </h2>
          </div>

          <div>
            <p className="text-[var(--text-subtle)]">
              Valor do aluguel
            </p>

            <h2 className="font-bold text-2xl text-green-400">
              R$ {contrato.valorAluguel}
            </h2>
          </div>

          <div>
            <p className="text-[var(--text-subtle)]">
              Data início
            </p>

            {/* Datas de contrato são guardadas como meia-noite UTC -- sem
                forçar UTC aqui, o fuso de Brasília (UTC-3) "voltava" um dia
                na exibição (10/12 aparecia como 09/12). */}
            <h2 className="font-bold text-2xl text-[var(--text)]">
              {contrato.dataInicio
                ? new Date(contrato.dataInicio).toLocaleDateString("pt-BR", { timeZone: "UTC" })
                : "-"}
            </h2>
          </div>

          <div>
            <p className="text-[var(--text-subtle)]">
              Data fim
            </p>

            <h2 className="font-bold text-2xl text-[var(--text)]">
              {contrato.dataFim
                ? new Date(contrato.dataFim).toLocaleDateString("pt-BR", { timeZone: "UTC" })
                : "Indeterminado"}
            </h2>
          </div>

          <div>
            <p className="text-[var(--text-subtle)]">
              Dia vencimento
            </p>

            <h2 className="font-bold text-2xl text-[var(--text)]">
              Dia {contrato.diaVencimento}
            </h2>
          </div>

          <div>
            <p className="text-[var(--text-subtle)]">
              Status
            </p>

            <span
              className={`px-4 py-2 rounded-xl text-sm font-medium ${
                contrato.status === "ATIVO"
                  ? "bg-green-100 text-green-700"
                  : contrato.status === "ENCERRADO"
                  ? "bg-gray-100 text-gray-700"
                  : "bg-red-100 text-red-700"
              }`}
            >
              {contrato.status}
            </span>

          </div>

          {contrato.clicksignEnviadoEm && (
            <div className="md:col-span-2">
              <p className="text-[var(--text-subtle)]">
                Verificação de identidade na assinatura (inquilino)
              </p>

              <span
                className={`inline-block mt-1 px-4 py-2 rounded-xl text-sm font-medium ${
                  contrato.assinaturaSelfieVerificada && contrato.assinaturaDocumentoVerificado
                    ? "bg-green-100 text-green-700"
                    : contrato.assinaturaSelfieVerificada || contrato.assinaturaDocumentoVerificado
                    ? "bg-yellow-100 text-yellow-700"
                    : "bg-red-100 text-red-700"
                }`}
              >
                {contrato.assinaturaSelfieVerificada && contrato.assinaturaDocumentoVerificado
                  ? "Documento + selfie confirmados"
                  : contrato.assinaturaDocumentoVerificado
                  ? "Documento confirmado (sem selfie)"
                  : contrato.assinaturaSelfieVerificada
                  ? "Selfie confirmada (sem documento)"
                  : "Nenhuma verificação confirmada"}
              </span>
            </div>
          )}

          {contrato.status === "ENCERRADO" && contrato.motivoEncerramento && (
            <div className="md:col-span-2">
              <p className="text-[var(--text-subtle)]">
                {contrato.motivoEncerramento === "FIM_DE_CONTRATO"
                  ? "Encerrado manualmente antes do fim previsto"
                  : "Encerrado por quebra de contrato"}
              </p>

              <h2 className={`font-bold text-xl ${contrato.motivoEncerramento === "FIM_DE_CONTRATO" ? "text-[var(--text)]" : "text-red-400"}`}>
                {{
                  FIM_DE_CONTRATO: "Fim do contrato (encerramento normal)",
                  ABANDONO: "Abandono",
                  INADIMPLENCIA: "Inadimplência",
                  QUEBRA_DO_INQUILINO: "Quebra do inquilino",
                }[contrato.motivoEncerramento] || contrato.motivoEncerramento}
              </h2>

              {contrato.observacaoEncerramento && (
                <p className="mt-1 text-[var(--text-muted)]">
                  {contrato.observacaoEncerramento}
                </p>
              )}
            </div>
          )}

        </div>

      </div>

      <ContratoHistoricoCard
        contrato={contrato}
      />

      <ContratoHistoricoFinanceiro
        contratoId={contrato.id}
      />

      <ContratoHistoricoEventos
        contrato={contrato}
      />

      <div className="bg-[var(--surface)] backdrop-blur-xl border border-[var(--border-token)] rounded-3xl p-8">

        <p className="text-[var(--text-subtle)] mb-4">
          Observações
        </p>

        <div className="bg-[var(--surface-2)] border border-[var(--border-token)] text-[var(--text-1)] rounded-2xl p-6">

          {
            contrato.observacoes ||
            "Nenhuma observação cadastrada."
          }

        </div>

      </div>

    </div>

  </MainLayout>
)}