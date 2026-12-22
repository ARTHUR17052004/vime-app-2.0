"use client";

import { useEffect, useRef, useState } from "react";
import { Camera as CameraIcon, Video, Square, RotateCcw, CheckCircle2 } from "lucide-react";

import Modal from "../ui/Modal";
import Button from "../ui/Button";
import Badge from "../ui/Badge";
import MidiaRemota from "../ui/MidiaRemota";
import { SolicitacaoService } from "../../../services/solicitacao.service";
import { lerArquivoComoDataUrl } from "../../../utils/arquivoMidia";

// Pedido do usuário em 18/12/2026: até 5 minutos de vídeo por produto.
// Vídeo em base64 cresce rápido (mesmo motivo de Vistoria, ver
// schema.prisma) -- pra um vídeo de 5min não estourar o limite de
// anexo (ver LIMITE_MIDIA_MB em arquivoMidia.js) nem ficar gigante,
// trava a GRAVAÇÃO em 1 Mbps (`videoBitsPerSecond` abaixo), suficiente
// pra "prova de serviço feito" -- 5min nesse bitrate dá uns 35-40MB.
const DURACAO_MAXIMA_VIDEO = 300;
const VIDEO_BITS_POR_SEGUNDO = 1_000_000;
const LIMITE_MIDIA_VIDEO_MB = 80;

function formatarTempo(segundosTotais) {
  const min = Math.floor(segundosTotais / 60);
  const seg = String(segundosTotais % 60).padStart(2, "0");
  return `${min}:${seg}`;
}

function tituloItem(item) {
  const partes = [item?.produto || "Produto"];
  if (item?.unidadeNome) partes.push(item.unidadeNome);
  if (item?.kitnetNumero) partes.push(item.kitnetNumero);
  return partes.join(" - ");
}

function mimeVideoSuportado() {
  if (typeof MediaRecorder === "undefined") return null;
  const candidatos = ["video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"];
  return candidatos.find((tipo) => MediaRecorder.isTypeSupported(tipo)) || null;
}

// Pedido do usuário em 18/12/2026: o zelador só consegue dar um produto
// como "feito" com uma foto ou vídeo tirado NA HORA -- câmera ao vivo
// (getUserMedia), nunca abrindo galeria/arquivo (por isso não existe
// nenhum <input type="file"> aqui, nem fallback pra ele -- ver
// CameraCapture.jsx, que tem esse fallback só pra fotos de chat
// comuns, e por isso não dá pra reaproveisar aqui do jeito que está).
// Abre no lugar da "Conversa" quando o zelador clica num produto na
// tabela de Produtos (ver solicitacoes/[id]/page.js).
export default function SolicitacaoItemModal({
  open,
  onClose,
  solicitacaoId,
  index,
  item,
  onConcluido,
}) {

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const gravadorRef = useRef(null);
  const pedacosRef = useRef([]);
  const cronometroRef = useRef(null);

  const [erroCamera, setErroCamera] = useState("");
  const [cameraPronta, setCameraPronta] = useState(false);
  const [gravando, setGravando] = useState(false);
  const [segundos, setSegundos] = useState(0);
  const [capturado, setCapturado] = useState(null); // { arquivo, tipo, previewUrl }
  const [enviando, setEnviando] = useState(false);
  const [erroEnvio, setErroEnvio] = useState("");

  const jaConcluido = Boolean(item?.concluido);

  function pararCamera() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (cronometroRef.current) {
      clearInterval(cronometroRef.current);
      cronometroRef.current = null;
    }
  }

  useEffect(() => {

    if (!open || jaConcluido) return undefined;

    let cancelado = false;

    setErroCamera("");
    setCameraPronta(false);
    setCapturado(null);
    setErroEnvio("");

    if (!navigator.mediaDevices?.getUserMedia) {
      setErroCamera("Esse navegador não suporta câmera ao vivo. Abra essa tela num celular com Chrome ou Safari atualizado.");
      return undefined;
    }

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false })
      .then((stream) => {

        if (cancelado) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;

        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }

      })
      .catch(() => {
        if (!cancelado) {
          setErroCamera("Não consegui abrir a câmera -- confirma se o navegador tem permissão de câmera pra esse site e tenta de novo.");
        }
      });

    return () => {
      cancelado = true;
      pararCamera();
    };

  }, [open, jaConcluido, item]);

  useEffect(() => {

    return () => {
      if (capturado?.previewUrl) URL.revokeObjectURL(capturado.previewUrl);
    };

  }, [capturado]);

  if (!open) return null;

  function tirarFoto() {

    const video = videoRef.current;
    if (!video || !video.videoWidth) return;

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const arquivo = new File([blob], `produto-${Date.now()}.jpg`, { type: "image/jpeg" });
        setCapturado({ arquivo, tipo: "foto", previewUrl: URL.createObjectURL(blob) });
        pararCamera();
      },
      "image/jpeg",
      0.85
    );

  }

  function iniciarGravacao() {

    const stream = streamRef.current;
    const mime = mimeVideoSuportado();

    if (!stream || !mime) {
      setErroCamera("Esse navegador não consegue gravar vídeo pela câmera. Tente tirar uma foto, ou abra num navegador mais recente.");
      return;
    }

    pedacosRef.current = [];

    const gravador = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: VIDEO_BITS_POR_SEGUNDO });

    gravador.ondataavailable = (e) => {
      if (e.data.size > 0) pedacosRef.current.push(e.data);
    };

    gravador.onstop = () => {

      const blob = new Blob(pedacosRef.current, { type: mime });
      const extensao = mime.startsWith("video/mp4") ? "mp4" : "webm";
      const arquivo = new File([blob], `produto-${Date.now()}.${extensao}`, { type: mime });

      setCapturado({ arquivo, tipo: "video", previewUrl: URL.createObjectURL(blob) });
      pararCamera();

    };

    gravadorRef.current = gravador;
    gravador.start();
    setGravando(true);
    setSegundos(0);

    cronometroRef.current = setInterval(() => {
      setSegundos((prev) => {
        const proximo = prev + 1;
        if (proximo >= DURACAO_MAXIMA_VIDEO) {
          pararGravacao();
        }
        return proximo;
      });
    }, 1000);

  }

  function pararGravacao() {
    if (gravadorRef.current && gravadorRef.current.state !== "inactive") {
      gravadorRef.current.stop();
    }
    setGravando(false);
    if (cronometroRef.current) {
      clearInterval(cronometroRef.current);
      cronometroRef.current = null;
    }
  }

  // Reabre a câmera -- o efeito acima só roda quando `open`/`item`
  // mudam, então precisa pedir o stream de novo manualmente aqui.
  // Usada tanto pra "tirar de novo" (depois de já ter capturado) quanto
  // pra retomar depois de um erro inicial de câmera -- limpa o erro
  // antigo ANTES de tentar, senão ele fica preso na tela mesmo quando a
  // nova tentativa dá certo (bug encontrado em 22/12/2026: zelador
  // ficava sem conseguir dar baixa no produto depois de uma falha de
  // câmera, porque esse estado só tinha botão "Cancelar").
  function reabrirCamera() {
    setErroCamera("");
    setCameraPronta(false);
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false })
      .then((stream) => {
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
      })
      .catch(() => setErroCamera("Não consegui abrir a câmera -- confirma se o navegador tem permissão de câmera pra esse site e tenta de novo."));
  }

  function tirarDeNovo() {
    setCapturado(null);
    setErroEnvio("");
    reabrirCamera();
  }

  async function confirmarConclusao() {

    if (!capturado) return;

    setEnviando(true);
    setErroEnvio("");

    try {

      const midiaDados = await lerArquivoComoDataUrl(
        capturado.arquivo,
        capturado.tipo === "video" ? { limiteMB: LIMITE_MIDIA_VIDEO_MB, limiteTotalMB: LIMITE_MIDIA_VIDEO_MB } : undefined
      );

      const atualizada = await SolicitacaoService.concluirItem(solicitacaoId, index, {
        midiaDados,
        midiaTipo: capturado.tipo,
      });

      onConcluido?.(atualizada);
      onClose();

    } catch (erro) {

      setErroEnvio(erro.message || "Erro ao concluir o produto.");

    } finally {

      setEnviando(false);

    }

  }

  function fechar() {
    pararCamera();
    onClose();
  }

  return (

    <Modal
      open={open}
      onClose={fechar}
      title={tituloItem(item)}
      size="md"
      closeOnOverlay={false}
      footer={
        jaConcluido ? (
          <div className="flex justify-end">
            <Button type="button" variant="secondary" onClick={fechar}>Fechar</Button>
          </div>
        ) : capturado ? (
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
            <Button type="button" variant="secondary" className="w-full sm:w-auto" onClick={tirarDeNovo} disabled={enviando}>
              <RotateCcw size={16} className="mr-1.5 inline" />
              Tirar de novo
            </Button>
            <Button type="button" className="w-full sm:w-auto" onClick={confirmarConclusao} disabled={enviando}>
              {enviando ? "Enviando..." : "Marcar como feito"}
            </Button>
          </div>
        ) : erroCamera ? (
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
            <Button type="button" variant="secondary" className="w-full sm:w-auto" onClick={fechar}>Cancelar</Button>
            <Button type="button" className="w-full sm:w-auto" onClick={reabrirCamera}>
              <RotateCcw size={16} className="mr-1.5 inline" />
              Tentar de novo
            </Button>
          </div>
        ) : (
          <div className="flex justify-end">
            <Button type="button" variant="secondary" onClick={fechar}>Cancelar</Button>
          </div>
        )
      }
    >

      {jaConcluido ? (

        <div className="space-y-4">

          <div className="flex items-center gap-2">
            <Badge variant="emerald">Feito</Badge>
            <span className="text-sm text-[var(--text-muted)]">
              por {item.concluidoPor || "-"}{item.concluidoEm ? ` em ${new Date(item.concluidoEm).toLocaleString("pt-BR")}` : ""}
            </span>
          </div>

          <div className="rounded-2xl overflow-hidden bg-black/20 aspect-video">
            <MidiaRemota
              src={SolicitacaoService.midiaItemUrl(solicitacaoId, index)}
              className="w-full h-full object-contain"
            />
          </div>

        </div>

      ) : (

        <div className="space-y-5">

          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant="yellow">Pendente</Badge>
            {item?.descricao && (
              <span className="text-sm text-[var(--text-muted)]">{item.descricao}</span>
            )}
          </div>

          {erroEnvio && (
            <p className="text-sm text-red-400">{erroEnvio}</p>
          )}

          {capturado ? (

            <div className="rounded-2xl overflow-hidden bg-black/20 aspect-video">
              {capturado.tipo === "video" ? (
                <video src={capturado.previewUrl} controls className="w-full h-full object-contain" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={capturado.previewUrl} alt="Foto capturada" className="w-full h-full object-contain" />
              )}
            </div>

          ) : erroCamera ? (

            <div className="rounded-2xl border border-[var(--border-token)] bg-[var(--surface-2)] px-6 py-10 text-center">
              <p className="text-sm text-[var(--text-muted)]">{erroCamera}</p>
            </div>

          ) : (

            <div className="relative rounded-2xl overflow-hidden bg-black aspect-video">

              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                onLoadedMetadata={() => setCameraPronta(true)}
                className="w-full h-full object-contain"
              />

              {gravando && (
                <div className="absolute top-3 left-3 flex items-center gap-1.5 rounded-full bg-black/60 px-3 py-1 text-xs font-semibold text-red-400">
                  <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                  {formatarTempo(segundos)} / {formatarTempo(DURACAO_MAXIMA_VIDEO)}
                </div>
              )}

            </div>

          )}

          {!capturado && !erroCamera && (

            <div className="flex items-center justify-center gap-6">

              <button
                type="button"
                onClick={tirarFoto}
                disabled={!cameraPronta || gravando}
                title="Tirar foto"
                className="
                  w-14 h-14 rounded-full
                  bg-[var(--surface-2)]
                  border border-[var(--border-token)]
                  disabled:opacity-40
                  flex items-center justify-center
                  text-[var(--text)]
                  transition active:scale-95
                "
              >
                <CameraIcon size={22} />
              </button>

              <button
                type="button"
                onClick={gravando ? pararGravacao : iniciarGravacao}
                disabled={!cameraPronta}
                title={gravando ? "Parar gravação" : "Gravar vídeo"}
                className={`
                  w-16 h-16 rounded-full
                  flex items-center justify-center
                  transition active:scale-95
                  disabled:opacity-40
                  ${gravando ? "bg-red-600 text-white" : "bg-white text-slate-900"}
                `}
              >
                {gravando ? <Square size={24} /> : <Video size={26} />}
              </button>

            </div>

          )}

          {capturado && (
            <p className="flex items-center justify-center gap-2 text-sm text-emerald-400">
              <CheckCircle2 size={16} />
              {capturado.tipo === "video" ? "Vídeo capturado" : "Foto capturada"} -- confirma ou tira de novo.
            </p>
          )}

        </div>

      )}

    </Modal>

  );

}
