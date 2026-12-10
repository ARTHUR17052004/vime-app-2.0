"use client";

import { useEffect, useState } from "react";

import {
  Users,
  Mail,
  FileSignature,
} from "lucide-react";

import { ClicksignService } from "@/services/clicksign.service";

function extrairDocumentos(resposta) {
  const data = resposta?.data || resposta;
  const lista = data?.documents || data?.data || [];
  return Array.isArray(lista) ? lista : [];
}

export default function AssinantesCard() {
  const [documentos, setDocumentos] = useState([]);
  const [contratos, setContratos] = useState([]);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    async function carregar() {
      try {
        const [resposta, respostaContratos] = await Promise.all([
          ClicksignService.listarDocumentos(),
          // Contratos de locação vão por envelope (API v3) e não trazem
          // "signers" prontos como a listagem de documentos avulsos (API
          // v1) -- o inquilino é o assinante que já conhecemos sem
          // precisar de outra chamada à Clicksign (bug relatado pelo
          // usuário em 10/12/2026: faltavam os assinantes dos contratos).
          ClicksignService.listarContratosEnviados().catch(() => ({ data: [] })),
        ]);
        setDocumentos(extrairDocumentos(resposta));
        setContratos((respostaContratos?.data || respostaContratos) || []);
      } catch (err) {
        console.error("Erro ao carregar assinantes:", err);
      } finally {
        setCarregando(false);
      }
    }

    carregar();
  }, []);

  // Assinantes são derivados dos "signers" que a Clicksign devolve junto
  // de cada documento avulso, mais o inquilino de cada contrato enviado
  // por envelope — quando não há nenhum dos dois ainda, não há como
  // listar assinantes (evitamos inventar dados).
  const assinantes = [
    ...documentos.flatMap((doc) =>
      Array.isArray(doc.signers)
        ? doc.signers.map((s) => ({ ...s, documento: doc.filename || doc.key }))
        : []
    ),
    ...contratos.map((c) => ({
      name: c.inquilino?.nome,
      email: c.inquilino?.email,
      documento: `Contrato - ${c.inquilino?.nome || "inquilino"}`,
    })),
  ];

  return (
    <div id="clicksign-assinantes" className="rounded-3xl border border-[var(--border-token)] bg-[var(--surface)] backdrop-blur-xl p-6 shadow-xl">

      <div className="flex items-center justify-between mb-6">

        <div>

          <h2 className="flex items-center gap-3 text-2xl font-bold text-[var(--text)]">

            <Users
              size={25}
              className="text-emerald-400"
            />

            Assinantes

          </h2>

          <p className="text-slate-400">

            Pessoas adicionadas como signatárias nos documentos enviados.

          </p>

        </div>

      </div>

      {carregando ? (
        <p className="text-center text-slate-400 py-6">Carregando...</p>
      ) : assinantes.length === 0 ? (
        <p className="text-center text-slate-500 py-6">
          Nenhum assinante cadastrado ainda. Adicione signatários ao enviar um documento em "Documentos".
        </p>
      ) : (
        <div className="space-y-4">

          {assinantes.map((assinante, index) => (

            <div
              key={index}
              className="rounded-2xl border border-[var(--border-token)] bg-[var(--surface-2)] p-5 transition hover:border-emerald-500/30"
            >

              <div className="flex items-center gap-4">

                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500/10 text-xl font-bold text-emerald-400">

                  {(assinante.name || assinante.email || "?").charAt(0).toUpperCase()}

                </div>

                <div>

                  <h3 className="text-lg font-semibold text-[var(--text)]">

                    {assinante.name || "Sem nome"}

                  </h3>

                  <p className="text-sm text-slate-400">

                    {assinante.documento}

                  </p>

                </div>

              </div>

              <div className="mt-5 grid gap-4 md:grid-cols-2">

                <div className="flex items-center gap-2 text-slate-300">

                  <Mail
                    size={17}
                    className="text-emerald-400"
                  />

                  {assinante.email || "—"}

                </div>

                <div className="flex items-center gap-2 text-slate-300">

                  <FileSignature
                    size={17}
                    className="text-blue-400"
                  />

                  {assinante.documento}

                </div>

              </div>

            </div>

          ))}

        </div>
      )}

    </div>
  );
}
