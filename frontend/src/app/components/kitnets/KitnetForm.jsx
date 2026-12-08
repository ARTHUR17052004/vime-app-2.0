"use client";

import { useEffect, useState } from "react";

import Input from "../ui/Input";
import Select from "../ui/Select";
import Button from "../ui/Button";
import Textarea from "../ui/Textarea";

import { UnidadeService } from "@/services/unidades.service";
import { CamposObrigatoriosService } from "@/services/camposObrigatorios.service";
import { obterCamposFaltando, mensagemCamposFaltando } from "@/utils/validacaoObrigatorios";
import { ContaPagamentoService } from "@/services/contaPagamento.service";
import ConfirmVistoriaEntregaModal from "../common/ConfirmVistoriaEntregaModal";

const CAMPOS = ["nome", "unidadeId", "numero", "metragem", "aluguel", "status", "observacoes"];

const SEMPRE_OBRIGATORIOS = new Set(["unidadeId", "numero", "metragem", "aluguel"]);

const ROTULOS = {
  nome: "Nome da Kitnet",
  unidadeId: "Residência",
  numero: "Número",
  metragem: "Metragem",
  aluguel: "Valor do Aluguel",
  status: "Status",
  observacoes: "Observações",
};

export default function KitnetForm({
  onSave,
  onCancel,
  kitnet,
}) {

  const [unidades, setUnidades] = useState([]);
  const [contas, setContas] = useState([]);

  const [obrigatorios, setObrigatorios] = useState(new Set());

  const [erro, setErro] = useState("");

  const [confirmVistoriaAberto, setConfirmVistoriaAberto] = useState(false);

  const [formData, setFormData] = useState({
    nome: "",
    unidadeId: "",
    unidadeNome: "",
    numero: "",
    metragem: "",
    aluguel: "",
    status: "DISPONIVEL",
    observacoes: "",
    contaPagamentoId: "",
    disjuntorDeviceId: "",
    limiteEnergiaKwh: "",
    fechaduraDeviceId: "",
  });

  /* ======================================
     CARREGA UNIDADES
  ====================================== */

  useEffect(() => {

    async function carregarUnidades() {

      try {

        const resposta =
          await UnidadeService.listar();

        const lista = Array.isArray(resposta)
          ? resposta
          : resposta.data || [];

        setUnidades(lista);

      } catch (err) {

        console.error(
          "Erro ao carregar unidades:",
          err
        );

      }

    }

    async function carregarObrigatorios() {

      try {

        const resposta = await CamposObrigatoriosService.listar("kitnet");
        const lista = Array.isArray(resposta) ? resposta : resposta.data || [];

        setObrigatorios(
          new Set(lista.filter((c) => c.obrigatorio).map((c) => c.campo))
        );

      } catch (err) {

        console.error(err);

      }

    }

    async function carregarContas() {

      try {

        const resposta = await ContaPagamentoService.listar();
        setContas(resposta.data || []);

      } catch (err) {

        console.error("Erro ao carregar contas:", err);

      }

    }

    carregarUnidades();
    carregarObrigatorios();
    carregarContas();

  }, []);

  /* ======================================
     EDIÇÃO
  ====================================== */

  useEffect(() => {

    if (kitnet) {

      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFormData({

        nome: kitnet.nome || "",

        unidadeId:
          kitnet.unidadeId || "",

        unidadeNome:
          kitnet.unidadeNome || "",

        numero:
          kitnet.numero || "",

        metragem:
          kitnet.metragem || "",

        aluguel:
          kitnet.aluguel || "",

        status:
          kitnet.status || "DISPONIVEL",

        observacoes:
          kitnet.observacoes || "",

        contaPagamentoId:
          kitnet.contaPagamentoId || "",

        disjuntorDeviceId:
          kitnet.disjuntorDeviceId || "",

        limiteEnergiaKwh:
          kitnet.limiteEnergiaKwh ?? "",

        fechaduraDeviceId:
          kitnet.fechaduraDeviceId || "",

      });

    } else {

      setFormData({

        nome: "",
        unidadeId: "",
        unidadeNome: "",
        numero: "",
        metragem: "",
        aluguel: "",
        status: "DISPONIVEL",
        observacoes: "",
        contaPagamentoId: "",
        disjuntorDeviceId: "",
        limiteEnergiaKwh: "",
        fechaduraDeviceId: "",

      });

    }

  }, [kitnet]);

  /* ======================================
     ALTERAÇÃO
  ====================================== */

  function handleChange(e) {

    const { name, value } = e.target;

    setErro("");

    if (name === "unidadeId") {

      const unidade = unidades.find(
        (u) => String(u.id) === value
      );

      setFormData((prev) => ({

        ...prev,

        unidadeId: value,

        unidadeNome:
          unidade?.nome || "",

      }));

      return;

    }

    setFormData((prev) => ({

      ...prev,

      [name]: value,

    }));

  }

  /* ======================================
     SALVAR
  ====================================== */

  function handleSubmit(e) {

    e.preventDefault();

    const exigidos = new Set([...obrigatorios, ...SEMPRE_OBRIGATORIOS]);

    const faltando = obterCamposFaltando(CAMPOS, formData, exigidos, ROTULOS);

    if (faltando.length > 0) {
      setErro(mensagemCamposFaltando(faltando));
      return;
    }

    setErro("");

    // Kitnet existente ficando vazia agora (Ocupada/Manutenção ->
    // Disponível) -- pergunta antes de salvar se é pra gerar a vistoria
    // de entrega automática, pra não deixar uma órfã quando já tem
    // locação marcada pro mesmo dia.
    if (kitnet && kitnet.status !== "DISPONIVEL" && formData.status === "DISPONIVEL") {
      setConfirmVistoriaAberto(true);
      return;
    }

    salvar();

  }

  function salvar(gerarVistoriaEntrega = true) {

    setConfirmVistoriaAberto(false);

    onSave({

      nome: formData.nome,

      unidadeId: formData.unidadeId,

      numero: formData.numero,

      metragem: Number(formData.metragem),

      aluguel: Number(formData.aluguel),

      status: formData.status,

      observacoes: formData.observacoes,

      contaPagamentoId: formData.contaPagamentoId || null,

      disjuntorDeviceId: formData.disjuntorDeviceId.trim() || null,

      limiteEnergiaKwh: formData.limiteEnergiaKwh === "" ? null : Number(formData.limiteEnergiaKwh),

      fechaduraDeviceId: formData.fechaduraDeviceId.trim() || null,

      gerarVistoriaEntrega,

    });

  }

  return (

    <>

    <form
      onSubmit={handleSubmit}
      noValidate
      className="space-y-8"
    >

      <div className="grid grid-cols-2 gap-6">

        <Input
          label="Nome da Kitnet"
          name="nome"
          value={formData.nome}
          onChange={handleChange}
          required={obrigatorios.has("nome")}
        />

        <Select
          label="Residência"
          name="unidadeId"
          value={formData.unidadeId}
          onChange={handleChange}
          required
        >

          <option
            value=""
            style={{
              backgroundColor:"#1d2833",
              color:"#fff",
            }}
          >
            Selecione...
          </option>

          {unidades.map((unidade) => (

            <option
              key={unidade.id}
              value={unidade.id}
              style={{
                backgroundColor:"#1d2833",
                color:"#fff",
              }}
            >
              {unidade.nome}
            </option>

          ))}

        </Select>

        <Input
          label="Número"
          required={obrigatorios.has("numero")}
          name="numero"
          value={formData.numero}
          onChange={handleChange}
        />

        <Input
          label="Metragem (m²)"
          required={obrigatorios.has("metragem")}
          name="metragem"
          type="number"
          value={formData.metragem}
          onChange={handleChange}
        />

        <Input
          label="Valor do aluguel"
          required={obrigatorios.has("aluguel")}
          name="aluguel"
          type="number"
          value={formData.aluguel}
          onChange={handleChange}
        />

        <Select
          label="Status"
          required={obrigatorios.has("status")}
          name="status"
          value={formData.status}
          onChange={handleChange}
        >

          <option
            value="DISPONIVEL"
            style={{
              backgroundColor:"#1d2833",
              color:"#fff",
            }}
          >
            Vazia
          </option>

          <option
            value="OCUPADA"
            style={{
              backgroundColor:"#1d2833",
              color:"#fff",
            }}
          >
            Ocupada
          </option>

          <option
            value="MANUTENCAO"
            style={{
              backgroundColor:"#1d2833",
              color:"#fff",
            }}
          >
            Manutenção
          </option>

        </Select>

        <Select
          label="Conta de pagamento"
          name="contaPagamentoId"
          value={formData.contaPagamentoId}
          onChange={handleChange}
        >

          <option
            value=""
            style={{ backgroundColor: "#1d2833", color: "#fff" }}
          >
            Usar a conta padrão do locador
          </option>

          {contas.map((conta) => (
            <option
              key={conta.id}
              value={conta.id}
              style={{ backgroundColor: "#1d2833", color: "#fff" }}
            >
              {conta.nome}
            </option>
          ))}

        </Select>

      </div>

      <p className="text-xs text-[var(--text-faint)] -mt-5">
        Só preencha &quot;Conta de pagamento&quot; se essa kitnet específica recebe por uma conta diferente da padrão do locador -- qualquer conta do sistema pode ser escolhida, não só as do locador dessa residência.
      </p>

      <div className="space-y-2">

        <p className="text-sm font-semibold text-[var(--text-muted)]">
          Rede de Energia (disjuntor Tuya)
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">

          <Input
            label="Device ID da Tuya"
            name="disjuntorDeviceId"
            value={formData.disjuntorDeviceId}
            onChange={handleChange}
            placeholder="Deixe em branco se ainda não conectou o disjuntor"
          />

          <Input
            label="Limite de energia (kWh/mês)"
            name="limiteEnergiaKwh"
            type="number"
            value={formData.limiteEnergiaKwh}
            onChange={handleChange}
            placeholder="Ex.: 100"
          />

        </div>

        <p className="text-xs text-[var(--text-faint)]">
          Só preencha o Device ID depois de conectar o disjuntor físico dessa kitnet na Tuya -- o resto (leitura, cobrança do excedente) funciona sozinho a partir daí. Acompanhe em <strong>Rede de Energia</strong>.
        </p>

        <p className="text-sm font-semibold text-[var(--text-muted)] mt-2">
          Fechadura digital (Tuya)
        </p>

        <Input
          label="Device ID da Tuya (fechadura)"
          name="fechaduraDeviceId"
          value={formData.fechaduraDeviceId}
          onChange={handleChange}
          placeholder="Deixe em branco se ainda não conectou a fechadura"
        />

        <p className="text-xs text-[var(--text-faint)]">
          Só preencha depois de conectar a fechadura física dessa kitnet na Tuya -- controle em <strong>Fechaduras</strong>.
        </p>

      </div>

      <Textarea
        label="Observações"
        required={obrigatorios.has("observacoes")}
        rows={5}
        name="observacoes"
        value={formData.observacoes}
        onChange={handleChange}
      />

      {erro && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-5 py-3 text-sm text-red-400">
          {erro}
        </div>
      )}

      <div
        className="
          sticky bottom-0 -mx-8 -mb-8 mt-4
          flex flex-col-reverse sm:flex-row sm:justify-end
          gap-3 sm:gap-4
          border-t
          border-[var(--border-token)]
          bg-[var(--surface)]
          px-8 py-5
        "
      >

        <Button
          type="button"
          variant="secondary"
          className="w-full sm:w-auto"
          onClick={onCancel}
        >
          Cancelar
        </Button>

        <Button type="submit" className="w-full sm:w-auto">

          {kitnet
            ? "Salvar Alterações"
            : "Cadastrar Kitnet"}

        </Button>

      </div>

    </form>

    <ConfirmVistoriaEntregaModal
      isOpen={confirmVistoriaAberto}
      nomeKitnet={formData.nome || kitnet?.nome}
      onEscolher={salvar}
    />

    </>

  );

}