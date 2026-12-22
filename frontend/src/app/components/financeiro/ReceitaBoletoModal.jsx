"use client";

import { useState } from "react";
import { Copy, Check, ExternalLink, FileWarning, Receipt, Clock, AlertCircle } from "lucide-react";
import { API_URL } from "../../../config/api";

// Boleto já enviado ao banco -- linkBoleto/linhaDigitavel/pixCopiaECola
// só existem depois do "Enviar Cobrança" dar certo (ver
// gatewayPagamentoService). Serve pra pegar o boleto/Pix na mão e
// mandar manualmente (ex.: WhatsApp, e-mail) quando o envio automático
// pro inquilino falhar por algum motivo -- sem precisar reemitir nada.
function CampoCopiavel({ rotulo, valor }) {

  const [copiado, setCopiado] = useState(false);

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(valor);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      // clipboard pode falhar (navegador antigo, http sem https) --
      // sem travar a tela, só não copia sozinho.
    }
  };

  return (
    <div>
      <label className="block text-xs text-[var(--text-faint)] mb-1.5">
        {rotulo}
      </label>
      <div className="flex items-center gap-2">
        <input
          readOnly
          value={valor}
          onFocus={(e) => e.target.select()}
          className="flex-1 min-w-0 border border-[var(--border-token)] bg-[var(--surface-2)] text-[var(--text)] rounded-xl p-3 text-sm font-mono truncate"
        />
        <button
          type="button"
          onClick={copiar}
          title="Copiar"
          className="shrink-0 w-11 h-11 rounded-xl border border-[var(--border-token)] bg-[var(--surface-2)] flex items-center justify-center hover:bg-[var(--surface-3)] transition"
        >
          {copiado ? (
            <Check size={18} className="text-emerald-400" />
          ) : (
            <Copy size={18} className="text-[var(--text-muted)]" />
          )}
        </button>
      </div>
      {copiado && (
        <p className="text-xs text-emerald-400 mt-1.5">Copiado!</p>
      )}
    </div>
  );

}

export default function ReceitaBoletoModal({ isOpen, onClose, receita }) {

  if (!isOpen || !receita) return null;

  const temBoleto = Boolean(receita.linkBoleto || receita.linhaDigitavel || receita.pixCopiaECola);

  // O link que o BB devolve (linkBoleto) é a página de "segunda via" dele
  // -- interativa, não um PDF de verdade. Pra baixar o arquivo de
  // verdade, usa o PDF que o próprio sistema gera com os mesmos dados
  // (mesmo código de barras/linha digitável) -- ver boletoPdfService.js
  // no backend. EFI e Asaas já devolvem um PDF real em linkBoleto, esses
  // continuam abrindo direto.
  const urlBoletoPdf =
    receita.gatewayProvider === "BB"
      ? `${API_URL}/boletos/${receita.id}.pdf`
      : receita.linkBoleto;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[var(--surface-inset)] p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="min-h-full flex items-center justify-center">
        <div className="bg-[var(--surface)] backdrop-blur-xl border border-[var(--border-token)] rounded-3xl shadow-[0_18px_45px_rgba(0,0,0,.35)] w-full max-w-lg p-8 relative">

          <button
            onClick={onClose}
            className="absolute top-5 right-5 text-2xl text-[var(--text-subtle)]"
          >
            ✕
          </button>

          <h2 className="text-2xl font-bold text-[var(--text)] mb-1">
            Boleto
          </h2>
          <p className="text-sm text-[var(--text-subtle)] mb-8">
            {receita.descricao}
            {receita.gatewayProvider ? ` -- via ${receita.gatewayProvider}` : ""}
          </p>

          {!temBoleto ? (

            <div className="flex items-start gap-3 rounded-2xl border border-yellow-500/20 bg-yellow-500/10 p-5 text-sm text-yellow-300">
              <FileWarning size={20} className="shrink-0 mt-0.5" />
              <p>
                Essa receita ainda não tem boleto gerado -- use &quot;Enviar Cobrança&quot; na lista primeiro.
              </p>
            </div>

          ) : (

            <div className="space-y-5">

              {receita.pixCopiaECola && (
                <CampoCopiavel rotulo="Pix Copia e Cola" valor={receita.pixCopiaECola} />
              )}

              {receita.linhaDigitavel && (
                <CampoCopiavel rotulo="Linha digitável" valor={receita.linhaDigitavel} />
              )}

              {urlBoletoPdf && (
                <a
                  href={urlBoletoPdf}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 w-full bg-emerald-700 hover:bg-emerald-600 transition text-white font-semibold rounded-xl py-3"
                >
                  <ExternalLink size={18} />
                  Abrir / Baixar PDF do boleto
                </a>
              )}

              <p className="text-xs text-[var(--text-faint)]">
                Esse é o mesmo boleto já emitido no banco -- abrir ou copiar aqui não gera (nem cobra) nada de novo.
              </p>

            </div>

          )}

          {/* Nota fiscal (NFS-e) -- só existe pra receitas de locador com
              emissão automática ligada (ARA, por enquanto). Emissão é
              assíncrona na Asaas (minutos até ficar AUTHORIZED), por
              isso os estados intermediários abaixo. */}
          {receita.notaFiscalId && (

            <div className="mt-5 pt-5 border-t border-[var(--border-token)]">

              <h3 className="text-sm font-semibold text-[var(--text)] mb-3 flex items-center gap-2">
                <Receipt size={16} />
                Nota Fiscal
              </h3>

              {receita.notaFiscalStatus === "AUTHORIZED" && receita.notaFiscalPdfUrl ? (

                <a
                  href={receita.notaFiscalPdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 w-full bg-indigo-700 hover:bg-indigo-600 transition text-white font-semibold rounded-xl py-3"
                >
                  <ExternalLink size={18} />
                  Abrir / Baixar PDF da nota{receita.notaFiscalNumero ? ` nº ${receita.notaFiscalNumero}` : ""}
                </a>

              ) : receita.notaFiscalStatus === "ERROR" || receita.notaFiscalStatus === "ERRO_AGENDAMENTO" ? (

                <div className="flex items-start gap-3 rounded-2xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-300">
                  <AlertCircle size={18} className="shrink-0 mt-0.5" />
                  <p>
                    Erro ao emitir a nota fiscal.
                    {receita.notaFiscalErro ? ` ${receita.notaFiscalErro}` : ""}
                  </p>
                </div>

              ) : (

                <div className="flex items-center gap-3 rounded-2xl border border-[var(--border-token)] bg-[var(--surface-2)] p-4 text-sm text-[var(--text-muted)]">
                  <Clock size={18} className="shrink-0" />
                  <p>Nota fiscal em processamento na prefeitura -- atualiza sozinha quando sair.</p>
                </div>

              )}

            </div>

          )}

        </div>
      </div>
    </div>
  );

}
