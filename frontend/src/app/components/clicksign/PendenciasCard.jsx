"use client";

import { useEffect, useState } from "react";

import {
  Clock3,
  ArrowRight,
} from "lucide-react";

import { ClicksignService } from "@/services/clicksign.service";
import { obterLinkClicksign } from "@/utils/clicksignLink";

function extrairDocumentos(resposta) {
  const data = resposta?.data || resposta;
  const lista = data?.documents || data?.data || [];
  return Array.isArray(lista) ? lista : [];
}

export default function PendenciasCard() {
  const [documentos, setDocumentos] = useState([]);
  const [contratos, setContratos] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [mostrarTodos, setMostrarTodos] = useState(false);

  useEffect(() => {
    async function carregar() {
      try {
        const [resposta, respostaContratos] = await Promise.all([
          ClicksignService.listarDocumentos(),
          // Contratos de locação vão por envelope (API v3), separado dos
          // documentos avulsos acima (API v1) -- sem isso um contrato de
          // verdade aguardando assinatura nunca aparecia aqui (bug
          // relatado pelo usuário em 10/12/2026).
          ClicksignService.listarContratosEnviados().catch(() => ({ data: [] })),
        ]);
        setDocumentos(extrairDocumentos(resposta));
        setContratos((respostaContratos?.data || respostaContratos) || []);
      } catch (err) {
        console.error("Erro ao carregar pendências:", err);
      } finally {
        setCarregando(false);
      }
    }

    carregar();
  }, []);

  // Só "running" conta como pendência de verdade — bate com a aba "Em
  // processo" do painel da própria Clicksign. Rascunho (nunca enviado)
  // e cancelado não são "aguardando assinatura".
  const pendentesDocumentos = documentos
    .filter((doc) => doc.status === "running")
    .map((doc) => ({
      chave: doc.key || doc.id,
      titulo: doc.filename || doc.key || "Documento",
      data: doc.uploaded_at || doc.created_at || 0,
      link: null,
    }));

  const pendentesContratos = contratos
    .filter((c) => c.status === "PENDENTE")
    .map((c) => ({
      chave: c.id,
      titulo: `Contrato - ${c.inquilino?.nome || "inquilino"}`,
      data: c.clicksignEnviadoEm || 0,
      link: c.clicksignSigningUrl || `/contratos/${c.id}`,
    }));

  const pendentes = [...pendentesDocumentos, ...pendentesContratos]
    .sort((a, b) => new Date(b.data).getTime() - new Date(a.data).getTime());

  const visiveis = mostrarTodos ? pendentes : pendentes.slice(0, 4);

  return (
    <div className="rounded-3xl border border-[var(--border-token)] bg-[var(--surface)] backdrop-blur-xl p-6 shadow-xl">

      <div className="flex items-center justify-between mb-6">

        <div>

          <h2 className="text-2xl font-bold text-[var(--text)]">

            Pendências

          </h2>

          <p className="text-slate-400">

            Acompanhe documentos que precisam de atenção.

          </p>

        </div>

        {pendentes.length > 4 && (
          <button
            onClick={() => setMostrarTodos(!mostrarTodos)}
            className="text-emerald-400 hover:text-emerald-300 transition"
          >
            {mostrarTodos ? "Ver menos" : "Ver tudo"}
          </button>
        )}

      </div>

      {carregando ? (
        <p className="text-center text-slate-400 py-4">Carregando...</p>
      ) : visiveis.length === 0 ? (
        <p className="text-center text-slate-500 py-4">
          Nenhuma pendência no momento.
        </p>
      ) : (
        <div className="space-y-4">

          {visiveis.map((item, index) => {

            return (

              <div
                key={item.chave || index}
                onClick={async () => {
                  if (item.link) {
                    // Contrato: link externo da Clicksign (assinar agora) ou,
                    // na falta dele, a página do contrato dentro do sistema.
                    if (item.link.startsWith("http")) {
                      window.open(item.link, "_blank");
                    } else {
                      window.location.href = item.link;
                    }
                    return;
                  }
                  if (!item.chave) return;
                  try {
                    const url = await obterLinkClicksign(item.chave);
                    window.open(url, "_blank");
                  } catch {
                    window.open("https://app.clicksign.com", "_blank");
                  }
                }}
                className="flex items-center justify-between rounded-2xl border border-[var(--border-token)] bg-[var(--surface-2)] p-4 transition hover:border-emerald-500/30 cursor-pointer"
              >

                <div className="flex items-center gap-4">

                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-700">

                    <Clock3
                      size={22}
                      className="text-yellow-400"
                    />

                  </div>

                  <div>

                    <h3 className="font-semibold text-[var(--text)]">

                      {item.titulo}

                    </h3>

                  </div>

                </div>

                <div className="flex items-center gap-4">

                  <span className="text-yellow-400 text-sm font-medium">

                    Aguardando Assinatura

                  </span>

                  <ArrowRight size={18} className="text-slate-500" />

                </div>

              </div>

            );

          })}

        </div>
      )}

    </div>
  );
}
