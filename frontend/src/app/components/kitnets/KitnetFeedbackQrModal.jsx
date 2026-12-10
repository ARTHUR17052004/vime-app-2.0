/* eslint-disable react-hooks/set-state-in-effect */

"use client";

import { useEffect, useState } from "react";

import Modal from "../ui/Modal";
import { FeedbackService } from "../../../services/feedback.service";

export default function KitnetFeedbackQrModal({
  aberto,
  kitnet,
  onFechar,
}) {

  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [dados, setDados] = useState(null);

  useEffect(() => {

    if (!aberto || !kitnet?.id) return;

    setCarregando(true);
    setErro("");
    setDados(null);

    FeedbackService.gerarQrCode(kitnet.id)
      .then((resposta) => setDados(resposta))
      .catch((err) => setErro(err.message || "Erro ao gerar o QR Code."))
      .finally(() => setCarregando(false));

  }, [aberto, kitnet?.id]);

  return (

    <Modal
      open={aberto}
      onClose={onFechar}
      title="QR Code de Feedback"
      subtitle={`Kitnet ${kitnet?.numero || kitnet?.nome || ""} -- fixo, não muda entre locações.`}
      size="sm"
    >

      <div className="flex flex-col items-center gap-4 py-2">

        {carregando && (
          <p className="text-[var(--text-subtle)] text-sm">Gerando QR Code...</p>
        )}

        {erro && (
          <div className="w-full rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-400">
            {erro}
          </div>
        )}

        {dados?.qrCode && (
          <>
            <img
              src={dados.qrCode}
              alt="QR Code de feedback da kitnet"
              className="w-56 h-56 rounded-xl border border-[var(--border-token)] bg-white p-3"
            />

            <p className="text-xs text-[var(--text-faint)] break-all text-center">
              {dados.link}
            </p>

            <p className="text-xs text-[var(--text-faint)] text-center">
              Imprima e cole na kitnet -- o inquilino escaneia e envia feedback sem precisar de login.
            </p>
          </>
        )}

      </div>

    </Modal>

  );

}
