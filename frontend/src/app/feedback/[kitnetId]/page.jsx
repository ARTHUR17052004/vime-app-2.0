"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { MessageSquareText } from "lucide-react";

import LoginBackground from "../../components/auth/LoginBackground";
import LoginLogo from "../../components/auth/LoginLogo";
import Button from "../../components/ui/Button";

import { FeedbackPublicoService } from "../../../services/feedbackPublico.service";

const CATEGORIAS = [
  { valor: "MANUTENCAO", rotulo: "Manutenção" },
  { valor: "LIMPEZA", rotulo: "Limpeza" },
  { valor: "BARULHO", rotulo: "Barulho" },
  { valor: "SEGURANCA", rotulo: "Segurança" },
  { valor: "ATENDIMENTO", rotulo: "Atendimento" },
  { valor: "OUTROS", rotulo: "Outros" },
];

const inputStyle = `
  w-full
  rounded-2xl
  border border-white/10
  bg-black/30
  backdrop-blur-xl
  text-white
  placeholder:text-gray-500
  outline-none
  px-5
  py-4
  transition-all
  duration-300
  focus:border-emerald-500/50
  focus:ring-2
  focus:ring-emerald-500/20
`;

export default function FeedbackPublicoPage() {

  const params = useParams();
  const kitnetId = params.kitnetId;

  const [kitnet, setKitnet] = useState(null);
  const [carregando, setCarregando] = useState(true);
  const [erroKitnet, setErroKitnet] = useState("");

  const [categoria, setCategoria] = useState("");
  const [descricao, setDescricao] = useState("");
  const [nomeInformado, setNomeInformado] = useState("");
  const [contatoInformado, setContatoInformado] = useState("");

  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const [enviado, setEnviado] = useState(false);

  useEffect(() => {

    if (!kitnetId) return;

    FeedbackPublicoService.buscarKitnet(kitnetId)
      .then((resposta) => setKitnet(resposta))
      .catch(() => setErroKitnet("Kitnet não encontrada. Confira o QR Code."))
      .finally(() => setCarregando(false));

  }, [kitnetId]);

  async function enviar(e) {

    e.preventDefault();

    if (!categoria) {
      setErro("Selecione uma categoria.");
      return;
    }

    if (!descricao.trim()) {
      setErro("Escreva uma descrição do problema.");
      return;
    }

    setErro("");
    setEnviando(true);

    try {

      await FeedbackPublicoService.enviar(kitnetId, {
        categoria,
        descricao,
        nomeInformado: nomeInformado || undefined,
        contatoInformado: contatoInformado || undefined,
      });

      setEnviado(true);

    } catch (err) {

      setErro(err.message || "Não foi possível enviar o feedback.");

    } finally {

      setEnviando(false);

    }

  }

  return (
    <main className="relative min-h-screen overflow-hidden">
      <LoginBackground />

      <div className="relative z-10 min-h-screen overflow-y-auto">
        <section className="flex items-center justify-center min-h-full px-6 py-12">

          <div
            className="
              w-full
              max-w-[470px]
              rounded-[34px]
              border border-white/10
              bg-gradient-to-br
              from-[#0c2216]/92
              via-[#0a1b13]/94
              to-[#08130e]/96
              backdrop-blur-2xl
              shadow-[0_30px_90px_rgba(0,0,0,.45)]
              px-10
              py-12
            "
          >

            <LoginLogo />

            <div className="mt-10 text-center">

              <h2 className="text-3xl font-black text-white">
                Deixe seu feedback
              </h2>

              {carregando ? (
                <p className="mt-3 text-[15px] text-gray-400">Carregando...</p>
              ) : kitnet ? (
                <p className="mt-3 text-[16px] leading-relaxed text-gray-300">
                  Kitnet {kitnet.numero || kitnet.nome} -- {kitnet.unidade?.nome}
                </p>
              ) : (
                <p className="mt-3 text-[15px] text-red-300">{erroKitnet}</p>
              )}

            </div>

            {!carregando && kitnet && (

              enviado ? (

                <div className="mt-10 rounded-2xl border border-emerald-500/20 bg-emerald-500/10 px-5 py-6 text-center">
                  <MessageSquareText className="mx-auto mb-2 text-emerald-300" size={28} />
                  <p className="text-emerald-300 font-semibold">Feedback enviado!</p>
                  <p className="text-sm text-emerald-200/80 mt-1">
                    Obrigado por avisar, vamos olhar com atenção.
                  </p>
                </div>

              ) : (

                <form onSubmit={enviar} className="mt-10 space-y-5">

                  {erro && (
                    <div className="rounded-2xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-300">
                      {erro}
                    </div>
                  )}

                  <div className="space-y-2">
                    <label className="block text-sm font-medium text-gray-300">
                      Categoria
                    </label>
                    <select
                      value={categoria}
                      onChange={(e) => setCategoria(e.target.value)}
                      className={inputStyle}
                      required
                    >
                      <option value="" className="bg-[#0a1b13]">Selecione...</option>
                      {CATEGORIAS.map((c) => (
                        <option key={c.valor} value={c.valor} className="bg-[#0a1b13]">
                          {c.rotulo}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-sm font-medium text-gray-300">
                      Descrição
                    </label>
                    <textarea
                      value={descricao}
                      onChange={(e) => setDescricao(e.target.value)}
                      placeholder="Conte o que está acontecendo..."
                      rows={4}
                      className={`${inputStyle} resize-none`}
                      required
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="block text-sm font-medium text-gray-300">
                      Seu nome (opcional)
                    </label>
                    <input
                      type="text"
                      value={nomeInformado}
                      onChange={(e) => setNomeInformado(e.target.value)}
                      placeholder="Pra sabermos quem enviou"
                      className={inputStyle}
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="block text-sm font-medium text-gray-300">
                      Contato (opcional)
                    </label>
                    <input
                      type="text"
                      value={contatoInformado}
                      onChange={(e) => setContatoInformado(e.target.value)}
                      placeholder="Telefone ou e-mail, se quiser resposta"
                      className={inputStyle}
                    />
                  </div>

                  <Button
                    login
                    type="submit"
                    loading={enviando}
                    className="w-full h-14 rounded-2xl text-lg font-semibold"
                  >
                    Enviar feedback
                  </Button>

                </form>

              )

            )}

          </div>

        </section>
      </div>
    </main>
  );

}
