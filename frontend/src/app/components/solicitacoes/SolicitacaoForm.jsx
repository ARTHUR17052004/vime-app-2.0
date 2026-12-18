"use client";

import { useEffect, useRef, useState } from "react";
import { Paperclip, X, Camera } from "lucide-react";

import Button from "../ui/Button";
import Input from "../ui/Input";
import Textarea from "../ui/Textarea";
import SeletorBusca from "../ui/SeletorBusca";
import CameraCapture, { cameraSuportada } from "../ui/CameraCapture";

import { CamposObrigatoriosService } from "../../../services/camposObrigatorios.service";
import { UnidadeService } from "../../../services/unidades.service";
import { KitnetService } from "../../../services/kitnets.service";
import { CentroCustoService } from "../../../services/centroCustos.service";
import { obterCamposFaltando, mensagemCamposFaltando } from "../../../utils/validacaoObrigatorios";
import { lerArquivoComoDataUrl } from "../../../utils/arquivoMidia";
import { ordenarPorNumero } from "../../../utils/ordenarKitnets";

const CAMPOS = ["titulo", "descricao", "prazo", "categoria", "valor", "unidadeId", "kitnetId", "centroCustoId"];

const ROTULOS = {
  titulo: "Título",
  descricao: "Descrição",
  prazo: "Prazo",
  categoria: "Categoria",
  valor: "Valor",
  unidadeId: "Residencial",
  kitnetId: "Kitnet",
  centroCustoId: "Centro de Custo",
};

// Sentinela só do front -- "Geral" quer dizer "nenhuma residência/kitnet
// específica" (null no banco), mesmo padrão de VistoriaForm.jsx. Pedido
// do usuário em 18/12/2026: escolher "Geral" em Residencial trava o
// campo Kitnet (não faz sentido escolher uma kitnet de uma solicitação
// que não é de nenhuma residência específica).
const GERAL = "GERAL";

// Pedido do usuário em 10/12/2026: categorizar a compra/solicitação pra
// dar pra ver gastos por categoria no Relatório (ver
// SolicitacaoRelatorios.jsx). Texto livre no banco, lista fixa aqui só
// pra manter consistência entre quem cadastra.
const CATEGORIAS = ["Material", "Mobília", "Serviço", "Manutenção", "Outro"];

export default function SolicitacaoForm({
  onSave,
  onCancelar,
  solicitacaoEditando,
}) {

  const [obrigatorios, setObrigatorios] = useState(new Set());

  const [erro, setErro] = useState("");

  useEffect(() => {

    async function carregarObrigatorios() {

      try {

        const resposta = await CamposObrigatoriosService.listar("solicitacao");
        const lista = Array.isArray(resposta) ? resposta : resposta.data || [];

        setObrigatorios(
          new Set(lista.filter((c) => c.obrigatorio).map((c) => c.campo))
        );

      } catch (err) {

        console.error(err);

      }

    }

    carregarObrigatorios();

  }, []);

  const [unidades, setUnidades] = useState([]);
  const [kitnets, setKitnets] = useState([]);
  const [centrosCusto, setCentrosCusto] = useState([]);

  useEffect(() => {

    async function carregarResidenciasEKitnets() {

      try {

        const [unidadesRes, kitnetsRes, centrosCustoRes] = await Promise.all([
          UnidadeService.listar(),
          KitnetService.listar(),
          CentroCustoService.listar(),
        ]);

        setUnidades(Array.isArray(unidadesRes) ? unidadesRes : unidadesRes.data || []);
        setKitnets(Array.isArray(kitnetsRes) ? kitnetsRes : kitnetsRes.data || []);

        const centrosCustoLista = Array.isArray(centrosCustoRes) ? centrosCustoRes : centrosCustoRes.data || [];
        setCentrosCusto(centrosCustoLista.filter((c) => c.ativo));

      } catch (err) {

        console.error(err);

      }

    }

    carregarResidenciasEKitnets();

  }, []);

  const [form, setForm] = useState({

    numero: "",
    titulo: "",
    descricao: "",
    prazo: "",
    categoria: "",
    valor: "",
    unidadeId: "",
    kitnetId: "",
    centroCustoId: "",

  });

  const [anexo, setAnexo] = useState(null);

  const inputArquivoRef = useRef(null);
  const inputCameraRef = useRef(null);
  const [cameraAberta, setCameraAberta] = useState(false);

  useEffect(() => {

    if (solicitacaoEditando) {

      // eslint-disable-next-line react-hooks/set-state-in-effect
      setForm({

        numero: solicitacaoEditando.numero || "",

        titulo: solicitacaoEditando.titulo || "",

        descricao: solicitacaoEditando.descricao || "",

        prazo: solicitacaoEditando.prazo
          ? new Date(solicitacaoEditando.prazo)
              .toISOString()
              .split("T")[0]
          : "",

        categoria: solicitacaoEditando.categoria || "",

        valor: solicitacaoEditando.valor ?? "",

        // null = "Geral" (sem residência/kitnet específica) -- mesmo
        // padrão de VistoriaForm, senão os selects ficam sem nada
        // marcado ao editar uma solicitação assim.
        unidadeId: solicitacaoEditando.unidadeId || GERAL,

        kitnetId: solicitacaoEditando.kitnetId || GERAL,

        centroCustoId: solicitacaoEditando.centroCustoId || "",

      });

      return;

    }

    setForm({

      // Gerado pelo backend na hora de salvar (número do pedido
      // sequencial -- 00001, 00002... -- ver solicitacaoService.criar).
      numero: "",

      titulo: "",

      descricao: "",

      prazo: "",

      categoria: "",

      valor: "",

      unidadeId: "",

      kitnetId: "",

      centroCustoId: "",

    });

    setAnexo(null);

  }, [solicitacaoEditando]);

  function alterarCampo(e) {
    setErro("");
    setForm((prev) => ({
      ...prev,
      [e.target.name]: e.target.value,
    }));
  }

  // Trocar a Residencial limpa a Kitnet escolhida -- mesmo padrão do
  // ContratoForm/VistoriaForm, pra nunca deixar uma Kitnet de outra
  // Residencial selecionada por engano. "Geral" em Residencial já é
  // "nenhuma kitnet específica" -- trava o campo Kitnet em Geral junto
  // (pedido do usuário em 18/12/2026).
  function alterarUnidade(unidadeId) {
    setErro("");
    setForm((prev) => ({
      ...prev,
      unidadeId,
      kitnetId: unidadeId === GERAL ? GERAL : "",
    }));
  }

  const kitnetsDaUnidade = ordenarPorNumero(
    kitnets.filter((kitnet) => kitnet.unidadeId === form.unidadeId)
  );

  async function selecionarArquivo(e) {

    const arquivo = e.target.files?.[0];
    e.target.value = "";

    if (!arquivo) return;

    try {

      const dados = await lerArquivoComoDataUrl(arquivo);

      setAnexo({
        nome: arquivo.name,
        tipo: arquivo.type || "application/octet-stream",
        dados,
      });

    } catch (erro) {

      alert(erro.message);

    }

  }

  function abrirCamera() {
    if (cameraSuportada()) {
      setCameraAberta(true);
    } else {
      inputCameraRef.current?.click();
    }
  }

  function aoCapturarFoto(arquivo) {
    setCameraAberta(false);
    selecionarArquivo({ target: { files: [arquivo], value: "" } });

  }

  function removerArquivo() {

    setAnexo(null);

    if (inputArquivoRef.current) {
      inputArquivoRef.current.value = "";
    }

    if (inputCameraRef.current) {
      inputCameraRef.current.value = "";
    }

  }

  function salvar(e) {

    e.preventDefault();

    const faltando = obterCamposFaltando(CAMPOS, form, obrigatorios, ROTULOS);

    if (faltando.length > 0) {
      setErro(mensagemCamposFaltando(faltando));
      return;
    }

    setErro("");

    onSave({
      ...form,
      valor: form.valor === "" ? null : Number(form.valor),
      unidadeId: form.unidadeId === GERAL ? null : (form.unidadeId || null),
      kitnetId: form.kitnetId === GERAL ? null : (form.kitnetId || null),
      centroCustoId: form.centroCustoId || null,
      anexo,
    });

  }

  const input = `
    w-full
    rounded-xl
    border
    border-[var(--border-token)]
    bg-[var(--surface-2)]
    px-4
    py-3
    text-[var(--text)]
    placeholder:text-[var(--text-faint)]
    outline-none
    focus:border-emerald-500
  `;

  return (

    <form
      onSubmit={salvar}
      noValidate
      className="space-y-8"
    >

      <div>

        <label className="block text-sm font-semibold text-[var(--text-muted)] mb-2">
          Número do Pedido
        </label>

        <Input
          readOnly
          name="numero"
          value={form.numero}
          placeholder="Gerado automaticamente ao salvar"
          className={`${input} bg-[var(--surface-3)]`}
        />

      </div>

      <div>

        <label className="block text-sm font-semibold text-[var(--text-muted)] mb-2">
          Título{obrigatorios.has("titulo") && <span className="text-red-400"> *</span>}
        </label>

        <Input
          name="titulo"
          value={form.titulo}
          onChange={alterarCampo}
          placeholder="Ex.: Troca de chuveiro"
          className={input}
          required={obrigatorios.has("titulo")}
        />

      </div>

      <div>

        <label className="block text-sm font-semibold text-[var(--text-muted)] mb-2">
          Descrição{obrigatorios.has("descricao") && <span className="text-red-400"> *</span>}
        </label>

        <Textarea
          rows={6}
          name="descricao"
          value={form.descricao}
          onChange={alterarCampo}
          placeholder="Descreva detalhadamente a solicitação..."
          className={`
            ${input}
            min-h-[160px]
            resize-none
          `}
          required={obrigatorios.has("descricao")}
        />

      </div>

      <div className="grid sm:grid-cols-2 gap-6">

        <div>

          <label className="block text-sm font-semibold text-[var(--text-muted)] mb-2">
            Residencial{obrigatorios.has("unidadeId") && <span className="text-red-400"> *</span>}
          </label>

          <SeletorBusca
            opcoes={[
              { value: GERAL, label: "🏢 Geral -- todas as residências" },
              ...unidades.map((u) => ({ value: u.id, label: u.nome })),
            ]}
            value={form.unidadeId}
            onChange={alterarUnidade}
            placeholder="Busque a residencial (VIME)"
            className={input}
            required={obrigatorios.has("unidadeId")}
          />

        </div>

        <div>

          <label className="block text-sm font-semibold text-[var(--text-muted)] mb-2">
            Kitnet{obrigatorios.has("kitnetId") && <span className="text-red-400"> *</span>}
          </label>

          <SeletorBusca
            opcoes={
              form.unidadeId === GERAL
                ? [{ value: GERAL, label: "🏢 Geral -- todas as kitnets" }]
                : kitnetsDaUnidade.map((k) => ({ value: k.id, label: k.nome || `Kitnet ${k.numero}` }))
            }
            value={form.kitnetId}
            onChange={(value) => { setErro(""); setForm((prev) => ({ ...prev, kitnetId: value })); }}
            placeholder={
              form.unidadeId === GERAL
                ? "Geral"
                : form.unidadeId
                ? "Busque a kitnet"
                : "Selecione uma residencial primeiro"
            }
            className={input}
            disabled={!form.unidadeId || form.unidadeId === GERAL}
            required={obrigatorios.has("kitnetId")}
          />

        </div>

      </div>

      <div>

        <label className="block text-sm font-semibold text-[var(--text-muted)] mb-2">
          Prazo{obrigatorios.has("prazo") && <span className="text-red-400"> *</span>}
        </label>

        <Input
          type="date"
          name="prazo"
          value={form.prazo}
          onChange={alterarCampo}
          className={input}
          required={obrigatorios.has("prazo")}
        />

      </div>

      <div className="grid sm:grid-cols-2 gap-6">

        <div>

          <label className="block text-sm font-semibold text-[var(--text-muted)] mb-2">
            Categoria{obrigatorios.has("categoria") && <span className="text-red-400"> *</span>}
          </label>

          <select
            name="categoria"
            value={form.categoria}
            onChange={alterarCampo}
            className={input}
            required={obrigatorios.has("categoria")}
          >
            <option value="">Selecione (opcional)</option>
            {CATEGORIAS.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>

        </div>

        <div>

          <label className="block text-sm font-semibold text-[var(--text-muted)] mb-2">
            Valor (R$){obrigatorios.has("valor") && <span className="text-red-400"> *</span>}
          </label>

          <Input
            type="number"
            step="0.01"
            min="0"
            name="valor"
            value={form.valor}
            onChange={alterarCampo}
            placeholder="0,00"
            className={input}
            required={obrigatorios.has("valor")}
          />

        </div>

      </div>

      <div>

        <label className="block text-sm font-semibold text-[var(--text-muted)] mb-2">
          Centro de Custo{obrigatorios.has("centroCustoId") && <span className="text-red-400"> *</span>}
        </label>

        <select
          name="centroCustoId"
          value={form.centroCustoId}
          onChange={alterarCampo}
          className={input}
          required={obrigatorios.has("centroCustoId")}
        >
          <option value="">Selecione (opcional)</option>
          {centrosCusto.map((c) => (
            <option key={c.id} value={c.id}>{c.nome}</option>
          ))}
        </select>

      </div>

      <div>

        <label className="block text-sm font-semibold text-[var(--text-muted)] mb-2">
          Anexo
        </label>

        {anexo ? (

          <div
            className="
              flex
              items-center
              justify-between
              rounded-xl
              border
              border-[var(--border-token)]
              bg-[var(--surface-2)]
              px-4
              py-3
            "
          >

            <span className="text-sm text-[var(--text-muted)] truncate">
              📎 {anexo.nome}
            </span>

            <button
              type="button"
              onClick={removerArquivo}
              className="text-[var(--text-subtle)] hover:text-red-400 transition"
            >
              <X size={18} />
            </button>

          </div>

        ) : (

          <div className="flex items-center gap-2">

            <button
              type="button"
              onClick={abrirCamera}
              title="Tirar foto"
              className="
                flex
                items-center
                justify-center
                rounded-xl
                border
                border-dashed
                border-[var(--border-token)]
                bg-[var(--surface-2)]
                px-4
                py-3
                text-[var(--text-subtle)]
                hover:bg-[var(--surface-3)]
                hover:text-[var(--text-1)]
                transition
              "
            >
              <Camera size={16} />
            </button>

            <button
              type="button"
              onClick={() => inputArquivoRef.current?.click()}
              className="
                flex-1
                flex
                items-center
                gap-2
                rounded-xl
                border
                border-dashed
                border-[var(--border-token)]
                bg-[var(--surface-2)]
                px-4
                py-3
                text-sm
                text-[var(--text-subtle)]
                hover:bg-[var(--surface-3)]
                hover:text-[var(--text-1)]
                transition
              "
            >
              <Paperclip size={16} />
              Anexar arquivo (imagem, PDF, etc.)
            </button>

          </div>

        )}

        <input
          ref={inputCameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={selecionarArquivo}
          className="hidden"
        />

        <input
          ref={inputArquivoRef}
          type="file"
          onChange={selecionarArquivo}
          className="hidden"
        />

        <CameraCapture
          aberto={cameraAberta}
          onFechar={() => setCameraAberta(false)}
          onCapturar={aoCapturarFoto}
        />

      </div>

      {erro && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-5 py-3 text-sm text-red-400">
          {erro}
        </div>
      )}

      {/* Fixo embaixo do modal (não rola junto com o formulário) --
          padrão do sistema no mobile: botão de enviar sempre visível,
          com Cancelar logo abaixo dele. */}
      <div
        className="
          sticky bottom-0 -mx-8 -mb-8 mt-6
          flex flex-col-reverse sm:flex-row sm:justify-end
          gap-3
          border-t border-[var(--border-token)]
          bg-[var(--surface)]
          px-8 py-5
        "
      >

        {onCancelar && (
          <Button type="button" variant="secondary" className="w-full sm:w-auto" onClick={onCancelar}>
            Cancelar
          </Button>
        )}

        <Button type="submit" className="w-full sm:w-auto">
          {solicitacaoEditando
            ? "Salvar Alterações"
            : "Salvar Solicitação"}
        </Button>

      </div>

    </form>

  );

}
