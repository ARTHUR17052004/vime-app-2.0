"use client";

import { useEffect, useState } from "react";

import { UnidadeService } from "@/services/unidades.service";
import { KitnetService } from "@/services/kitnets.service";
import { CentroCustoService } from "@/services/centroCustos.service";
import { CamposObrigatoriosService } from "@/services/camposObrigatorios.service";
import { obterCamposFaltando, mensagemCamposFaltando } from "@/utils/validacaoObrigatorios";
import { ordenarPorNumero } from "@/utils/ordenarKitnets";

// Categoria/Descrição/Valor são colunas obrigatórias no banco -- não
// tem como ficarem em branco independente do que for configurado.
const SEMPRE_OBRIGATORIOS = new Set(["categoria", "descricao", "valor"]);

const CAMPOS = ["categoria", "descricao", "valor", "unidadeId", "kitnetId", "centroCustoId", "status", "dataPagamento"];

const ROTULOS = {
  categoria: "Categoria",
  descricao: "Descrição",
  valor: "Valor",
  unidadeId: "Residencial",
  kitnetId: "Kitnet",
  centroCustoId: "Centro de Custo",
  status: "Status",
  dataPagamento: "Data de Pagamento",
};

// Sentinela só do front -- "Geral" quer dizer "nenhuma residência/kitnet
// específica" (null no banco), mesmo padrão de VistoriaForm/SolicitacaoForm.
// Escolher "Geral" em Residencial trava o campo Kitnet (pedido do
// usuário em 18/12/2026).
const GERAL = "GERAL";

export default function DespesaForm({
  onSave,
  despesaEditando,
}) {
  const [residencias, setResidencias] = useState([]);
  const [kitnets, setKitnets] = useState([]);
  const [centrosCusto, setCentrosCusto] = useState([]);

  const [obrigatorios, setObrigatorios] = useState(new Set());
  const [erro, setErro] = useState("");

  const [formData, setFormData] =
    useState({
      categoria:
        "Manutenção e Reparo",

      descricao: "",

      valor: "",

      status: "PAGO",

      dataPagamento: "",

      unidadeId: "",

      kitnetId: "",

      centroCustoId: "",
    });

  useEffect(() => {
    async function carregarResidencias() {
      try {
        const [unidadesRes, kitnetsRes, centrosCustoRes] = await Promise.all([
          UnidadeService.listar(),
          KitnetService.listar(),
          CentroCustoService.listar(),
        ]);

        setResidencias(
          Array.isArray(unidadesRes) ? unidadesRes : unidadesRes.data || []
        );
        setKitnets(
          Array.isArray(kitnetsRes) ? kitnetsRes : kitnetsRes.data || []
        );

        const centrosCustoLista = Array.isArray(centrosCustoRes) ? centrosCustoRes : centrosCustoRes.data || [];
        setCentrosCusto(centrosCustoLista.filter((c) => c.ativo));
      } catch (err) {
        console.error("Erro ao carregar residências:", err);
      }
    }

    async function carregarObrigatorios() {

      try {

        const resposta = await CamposObrigatoriosService.listar("despesa");
        const lista = Array.isArray(resposta) ? resposta : resposta.data || [];

        setObrigatorios(
          new Set(lista.filter((c) => c.obrigatorio).map((c) => c.campo))
        );

      } catch (err) {

        console.error(err);

      }

    }

    carregarResidencias();
    carregarObrigatorios();
  }, []);

  useEffect(() => {
    if (despesaEditando) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFormData({
        unidadeId: "",
        kitnetId: "",
        centroCustoId: "",
        ...despesaEditando,
        // null = "Geral" (sem residência/kitnet específica) -- mesmo
        // padrão de VistoriaForm/SolicitacaoForm, senão os selects
        // ficam sem nada marcado ao editar uma despesa assim.
        unidadeId: despesaEditando.unidadeId || GERAL,
        kitnetId: despesaEditando.kitnetId || GERAL,
      });
    }
  }, [despesaEditando]);

  const handleChange = (e) => {
    const { name, value } = e.target;

    // Trocar a Residencial limpa a Kitnet escolhida -- mesmo padrão do
    // ContratoForm/VistoriaForm/SolicitacaoForm. "Geral" em Residencial
    // já é "nenhuma kitnet específica" -- trava o campo Kitnet em Geral
    // junto (pedido do usuário em 18/12/2026).
    if (name === "unidadeId") {
      setFormData((prev) => ({
        ...prev,
        unidadeId: value,
        kitnetId: value === GERAL ? GERAL : "",
      }));
      return;
    }

    setFormData({
      ...formData,
      [name]: value,
    });
  };

  const kitnetsDaResidencia = ordenarPorNumero(
    kitnets.filter((kitnet) => kitnet.unidadeId === formData.unidadeId)
  );

  const handleSubmit = (e) => {
    e.preventDefault();

    const exigidos = new Set([...obrigatorios, ...SEMPRE_OBRIGATORIOS]);

    const faltando = obterCamposFaltando(CAMPOS, formData, exigidos, ROTULOS);

    if (faltando.length > 0) {
      setErro(mensagemCamposFaltando(faltando));
      return;
    }

    setErro("");

    onSave({
      ...formData,
      unidadeId: formData.unidadeId === GERAL ? null : (formData.unidadeId || null),
      kitnetId: formData.kitnetId === GERAL ? null : (formData.kitnetId || null),
      centroCustoId: formData.centroCustoId || null,
    });
  };

  const inputStyle =
    "border border-[var(--border-token)] bg-[var(--surface-2)] text-[var(--text)] rounded-xl p-3 w-full";

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="space-y-6"
    >
      <h2 className="text-3xl font-bold text-[var(--text)]">
        {despesaEditando
          ? "Editar Despesa"
          : "Nova Despesa"}
      </h2>

      <div className="grid md:grid-cols-2 gap-5">

        <div>
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            Categoria<span className="ml-1 text-red-400">*</span>
          </label>
          <select
            name="categoria"
            value={formData.categoria}
            onChange={handleChange}
            required
            className={inputStyle}
          >
            <option>Internet</option>
            <option>Manutenção e Reparo</option>
            <option>Impostos e Taxas</option>
            <option>Água</option>
            <option>Energia</option>
            <option>Sistema</option>
            <option>Salário da Manutenção</option>
            <option>Serasa</option>
            <option>Outros</option>
          </select>
        </div>

        <div>
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            Data de Pagamento{obrigatorios.has("dataPagamento") && <span className="text-red-400"> *</span>}
          </label>
          <input
            type="date"
            name="dataPagamento"
            required={obrigatorios.has("dataPagamento")}
            value={formData.dataPagamento}
            onChange={handleChange}
            className={`${inputStyle} w-full`}
          />
        </div>

        <div>
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            Valor<span className="ml-1 text-red-400">*</span>
          </label>
          <input
            name="valor"
            placeholder="Valor"
            value={formData.valor}
            onChange={handleChange}
            className={inputStyle}
            required
          />
        </div>

        <div>
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            Status{obrigatorios.has("status") && <span className="text-red-400"> *</span>}
          </label>
          <select
            name="status"
            value={formData.status}
            onChange={handleChange}
            required={obrigatorios.has("status")}
            className={inputStyle}
          >
            <option value="PAGO">Pago</option>
            <option value="PENDENTE">Pendente</option>
          </select>
        </div>

        <div>
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            Residencial{obrigatorios.has("unidadeId") && <span className="text-red-400"> *</span>}
          </label>
          <select
            name="unidadeId"
            value={formData.unidadeId || ""}
            onChange={handleChange}
            required={obrigatorios.has("unidadeId")}
            className={inputStyle}
          >
            <option value="">Selecione (opcional)</option>
            <option value={GERAL}>🏢 Geral -- todas as residências</option>
            {residencias.map((residencia) => (
              <option key={residencia.id} value={residencia.id}>
                {residencia.nome}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            Kitnet{obrigatorios.has("kitnetId") && <span className="text-red-400"> *</span>}
          </label>
          <select
            name="kitnetId"
            value={formData.kitnetId || ""}
            onChange={handleChange}
            required={obrigatorios.has("kitnetId")}
            disabled={!formData.unidadeId || formData.unidadeId === GERAL}
            className={inputStyle}
          >
            {formData.unidadeId === GERAL ? (
              <option value={GERAL}>🏢 Geral -- todas as kitnets</option>
            ) : (
              <>
                <option value="">
                  {formData.unidadeId ? "Selecione (opcional)" : "Selecione uma residencial primeiro"}
                </option>
                {kitnetsDaResidencia.map((kitnet) => (
                  <option key={kitnet.id} value={kitnet.id}>
                    {kitnet.nome || `Kitnet ${kitnet.numero}`}
                  </option>
                ))}
              </>
            )}
          </select>
        </div>

        <div>
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            Centro de Custo{obrigatorios.has("centroCustoId") && <span className="text-red-400"> *</span>}
          </label>
          <select
            name="centroCustoId"
            value={formData.centroCustoId || ""}
            onChange={handleChange}
            required={obrigatorios.has("centroCustoId")}
            className={inputStyle}
          >
            <option value="">Selecione (opcional)</option>
            {centrosCusto.map((c) => (
              <option key={c.id} value={c.id}>{c.nome}</option>
            ))}
          </select>
        </div>

        <div className="md:col-span-2">
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            Descrição<span className="ml-1 text-red-400">*</span>
          </label>
          <textarea
            name="descricao"
            placeholder="Descrição"
            value={formData.descricao}
            onChange={handleChange}
            className={`${inputStyle} min-h-[160px] resize-none`}
            required
          />
        </div>

      </div>

      {erro && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-5 py-3 text-sm text-red-400">
          {erro}
        </div>
      )}

      <div className="flex justify-end">
        <button
          className="
            bg-green-700
            text-[var(--text)]
            px-6
            py-3
            rounded-xl
          "
        >
          Salvar
        </button>
      </div>

    </form>
  );
}