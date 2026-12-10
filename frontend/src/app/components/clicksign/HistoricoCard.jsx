"use client";

import { useEffect, useState } from "react";

import {
  History,
  CheckCircle2,
  XCircle,
  Clock3,
} from "lucide-react";

import { ClicksignService } from "@/services/clicksign.service";

function extrairDocumentos(resposta) {
  const data = resposta?.data || resposta;
  const lista = data?.documents || data?.data || [];
  return Array.isArray(lista) ? lista : [];
}

function infoEvento(doc) {
  if (doc.status === "canceled") {
    return { titulo: "Documento cancelado", cor: "text-red-400", icone: XCircle };
  }
  if (doc.finished || doc.status === "closed") {
    return { titulo: "Documento concluído", cor: "text-emerald-400", icone: CheckCircle2 };
  }
  return { titulo: "Aguardando assinatura", cor: "text-yellow-400", icone: Clock3 };
}

function infoEventoContrato(c) {
  if (c.status === "CANCELADO") {
    return { titulo: "Contrato cancelado", cor: "text-red-400", icone: XCircle };
  }
  if (c.status === "ATIVO") {
    return { titulo: "Contrato assinado", cor: "text-emerald-400", icone: CheckCircle2 };
  }
  return { titulo: "Aguardando assinatura", cor: "text-yellow-400", icone: Clock3 };
}

export default function HistoricoCard() {
  const [documentos, setDocumentos] = useState([]);
  const [contratos, setContratos] = useState([]);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    async function carregar() {
      try {
        const [resposta, respostaContratos] = await Promise.all([
          ClicksignService.listarDocumentos(),
          // Contratos de locação vão por envelope (API v3), separado dos
          // documentos avulsos (API v1) -- sem isso o histórico nunca
          // mostrava os contratos de verdade enviados pelo sistema, só os
          // documentos soltos da tela de "Documentos" (bug relatado pelo
          // usuário em 10/12/2026).
          ClicksignService.listarContratosEnviados().catch(() => ({ data: [] })),
        ]);
        setDocumentos(extrairDocumentos(resposta));
        setContratos((respostaContratos?.data || respostaContratos) || []);
      } catch (err) {
        console.error("Erro ao carregar histórico:", err);
      } finally {
        setCarregando(false);
      }
    }

    carregar();
  }, []);

  const eventos = [
    ...documentos.map((doc) => ({
      chave: doc.key || doc.id,
      data: doc.uploaded_at || doc.created_at || 0,
      ...infoEvento(doc),
      subtitulo: doc.filename || doc.key || "Documento",
    })),
    ...contratos.map((c) => ({
      chave: c.id,
      data: c.clicksignEnviadoEm || 0,
      ...infoEventoContrato(c),
      subtitulo: `Contrato - ${c.inquilino?.nome || "inquilino"}`,
    })),
  ].sort((a, b) => new Date(b.data).getTime() - new Date(a.data).getTime());

  return (
    <div id="clicksign-historico" className="rounded-3xl border border-[var(--border-token)] bg-[var(--surface)] backdrop-blur-xl p-6 shadow-xl">

      <div className="mb-6 flex items-center justify-between">

        <div>

          <h2 className="flex items-center gap-3 text-2xl font-bold text-[var(--text)]">

            <History
              size={25}
              className="text-emerald-400"
            />

            Histórico

          </h2>

          <p className="text-slate-400">

            Últimas movimentações da integração Clicksign.

          </p>

        </div>

      </div>

      {carregando ? (
        <p className="text-center text-slate-400 py-6">Carregando...</p>
      ) : eventos.length === 0 ? (
        <p className="text-center text-slate-500 py-6">
          Nenhuma movimentação registrada ainda. O histórico é preenchido conforme documentos são enviados e assinados.
        </p>
      ) : (
        <div className="space-y-5">

          {eventos.map((evento, index) => {

            const Icon = evento.icone;

            return (

              <div
                key={evento.chave || index}
                className="flex gap-4"
              >

                <div className="flex flex-col items-center">

                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-800">

                    <Icon
                      size={20}
                      className={evento.cor}
                    />

                  </div>

                  {index !== eventos.length - 1 && (
                    <div className="mt-2 h-12 w-px bg-slate-700" />
                  )}

                </div>

                <div className="flex-1 rounded-2xl border border-[var(--border-token)] bg-[var(--surface-2)] p-4">

                  <h3 className="font-semibold text-[var(--text)]">

                    {evento.titulo}

                  </h3>

                  <p className="mt-2 text-sm text-slate-400">

                    {evento.subtitulo}

                  </p>

                </div>

              </div>

            );

          })}

        </div>
      )}

    </div>
  );
}
