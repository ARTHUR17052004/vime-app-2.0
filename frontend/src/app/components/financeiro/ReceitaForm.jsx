"use client";

import { useEffect, useState } from "react";

import { InquilinoService } from "../../../services/inquilinos.service";
import SelectBusca from "../common/SelectBusca";
import { CamposObrigatoriosService } from "../../../services/camposObrigatorios.service";
import { ReceitaService } from "../../../services/financeiro.service";
import { obterCamposFaltando, mensagemCamposFaltando } from "../../../utils/validacaoObrigatorios";

// Categoria/Descrição/Valor são colunas obrigatórias no banco -- não
// tem como ficarem em branco independente do que for configurado.
const SEMPRE_OBRIGATORIOS = new Set(["categoria", "descricao", "valor"]);

const CAMPOS = ["categoria", "descricao", "valor", "inquilinoId", "status", "vencimento", "dataPagamento"];

const ROTULOS = {
  categoria: "Categoria",
  descricao: "Descrição",
  valor: "Valor",
  inquilinoId: "Inquilino",
  status: "Status",
  vencimento: "Vencimento",
  dataPagamento: "Data de Pagamento",
};

export default function ReceitaForm({
  onSave,
  receitaEditando,
}) {
  const [formData, setFormData] =
    useState({
      categoria: "Aluguel",
      descricao: "",
      valor: "",
      status: "PENDENTE",
      vencimento: "",
      dataPagamento: "",
      inquilinoId: "",
    });

  const [inquilinos, setInquilinos] = useState([]);

  // Conta/taxa que vai valer pra essa receita -- resolvida pelo
  // backend (locador do inquilino -> conta dele, ou a conta padrão do
  // sistema). Só pra exibir; Valor a Receber e Taxa Cobrada são
  // sempre campos calculados, nunca editáveis aqui.
  const [contaInfo, setContaInfo] = useState({ contaNome: null, taxaBoletoValor: 0 });

  const [obrigatorios, setObrigatorios] = useState(new Set());
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  // Editar uma receita já lançada é sensível -- pedido explícito de
  // travar isso com motivo + a própria senha de quem está editando
  // (ver exigirConfirmacaoEdicaoValor no backend). Aparece em QUALQUER
  // edição (nunca na criação).
  const [confirmandoValor, setConfirmandoValor] = useState(false);
  const [motivoEdicaoValor, setMotivoEdicaoValor] = useState("");
  const [senhaConfirmacao, setSenhaConfirmacao] = useState("");
  const [erroConfirmacaoValor, setErroConfirmacaoValor] = useState("");
  const [payloadPendente, setPayloadPendente] = useState(null);

  // "Já nasce inadimplente" -- só na criação (editar já tem o fluxo
  // dedicado nos 3 pontinhos do Financeiro). Classificar inadimplência
  // é ação sensível (exigirConfirmacaoInadimplencia no backend exige
  // motivo + observação + senha), então pede os 3 aqui também, mesmo
  // sendo logo na criação. Pedido do usuário em 26/11/2026.
  const [inadimplenteNaCriacao, setInadimplenteNaCriacao] = useState(false);
  const [motivoInadimplenciaCriacao, setMotivoInadimplenciaCriacao] = useState("");
  const [observacaoInadimplenciaCriacao, setObservacaoInadimplenciaCriacao] = useState("");
  const [senhaInadimplenciaCriacao, setSenhaInadimplenciaCriacao] = useState("");

  // Só uma calculadora rápida pra somar um excedente (ex.: energia que
  // passou da franquia) em cima do Valor cobrado -- não é um campo à
  // parte salvo no banco, só soma no "valor" normal da receita (que já
  // é o que o pagador vai pagar no boleto). Pedido do usuário em
  // 10/12/2026.
  const [excedenteValor, setExcedenteValor] = useState("");

  useEffect(() => {

    async function carregarInquilinos() {

      try {

        const resposta = await InquilinoService.listar();

        const lista = Array.isArray(resposta) ? resposta : resposta.data || [];

        setInquilinos(lista);

      } catch (err) {

        console.error("Erro ao carregar inquilinos:", err);

      }

    }

    async function carregarObrigatorios() {

      try {

        const resposta = await CamposObrigatoriosService.listar("receita");
        const lista = Array.isArray(resposta) ? resposta : resposta.data || [];

        setObrigatorios(
          new Set(lista.filter((c) => c.obrigatorio).map((c) => c.campo))
        );

      } catch (err) {

        console.error(err);

      }

    }

    carregarInquilinos();
    carregarObrigatorios();

  }, []);

  useEffect(() => {
    if (receitaEditando) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setFormData({
        ...receitaEditando,
        inquilinoId: receitaEditando.inquilinoId || "",
      });
    }
  }, [receitaEditando]);

  // A conta (e a taxa dela) depende de quem vai pagar -- refaz a
  // consulta toda vez que o inquilino muda, pra sempre mostrar o par
  // certo valor/taxa antes mesmo de salvar.
  useEffect(() => {

    let cancelado = false;

    ReceitaService.taxaBoleto({ inquilinoId: formData.inquilinoId || undefined })
      .then((resposta) => {
        if (cancelado) return;
        const dados = resposta.data || resposta;
        setContaInfo({
          contaNome: dados.contaNome || null,
          taxaBoletoValor: dados.taxaBoletoValor || 0,
        });
      })
      .catch((err) => console.error("Erro ao buscar taxa de boleto:", err));

    return () => {
      cancelado = true;
    };

  }, [formData.inquilinoId]);

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]:
        e.target.value,
    });
  };

  // Inquilino já tem o valor do aluguel cadastrado na kitnet -- puxa
  // sozinho pra Valor e monta a Descrição no mesmo padrão já usado na
  // recorrência automática (cobrancaRecorrenteService). Continua
  // editável depois, é só um ponto de partida.
  const handleChangeInquilino = (inquilinoId) => {

    const inquilino = inquilinos.find((i) => i.id === inquilinoId);

    setFormData((atual) => {

      const atualizado = { ...atual, inquilinoId };

      if (inquilino && atual.categoria === "Aluguel") {

        const agora = new Date();

        if (inquilino.kitnet?.aluguel != null) {
          atualizado.valor = String(inquilino.kitnet.aluguel);
        }

        atualizado.descricao = `Aluguel - ${agora.getMonth() + 1}/${agora.getFullYear()}`;

        // Dia de vencimento: primeiro o do CONTRATO em vigor desse
        // inquilino (Contrato.diaVencimento -- editável por contrato,
        // ver "Editar Contrato"; bug corrigido em 29/12/2026: um
        // contrato com dia customizado, ex. 21, gerava receita com o
        // dia default da Residência, ex. 10, porque esse campo nunca
        // era consultado aqui). Só cai pro dia fixo da Residência ou
        // pelo dia do mês do início do contrato (mesmo padrão default
        // da etapa 3 do cadastro de inquilino -- ver ContratoForm.jsx)
        // quando o inquilino não tem Contrato cadastrado (dado legado).
        // Preenche o mês ATUAL (não o próximo, diferente da
        // recorrência automática -- aqui é lançamento manual, pro mês
        // que o admin está olhando), e nunca estoura o mês (ex.: dia
        // 31 em fevereiro vira o último dia). Continua editável depois
        // -- só o ponto de partida. Pedido do usuário em 26/11/2026.
        const diaVencimento =
          inquilino.contratos?.[0]?.diaVencimento ||
          inquilino.kitnet?.unidade?.vencimento ||
          (inquilino.dataInicioContrato ? new Date(inquilino.dataInicioContrato).getUTCDate() : null);

        if (diaVencimento) {

          const ultimoDiaDoMes = new Date(agora.getFullYear(), agora.getMonth() + 1, 0).getDate();
          const dia = Math.min(diaVencimento, ultimoDiaDoMes);
          const vencimento = new Date(agora.getFullYear(), agora.getMonth(), dia);

          atualizado.vencimento = vencimento.toISOString().slice(0, 10);

        }

      }

      return atualizado;

    });

  };

  const handleSomarExcedente = () => {

    const numeroExcedente = Number(String(excedenteValor).replace(",", "."));

    if (!excedenteValor || Number.isNaN(numeroExcedente) || numeroExcedente <= 0) return;

    const valorAtual = Number(String(formData.valor).replace(",", ".")) || 0;

    setFormData((atual) => ({
      ...atual,
      valor: String(Math.round((valorAtual + numeroExcedente) * 100) / 100),
    }));

    setExcedenteValor("");

  };

  const numeroValor = Number(String(formData.valor).replace(",", "."));
  const valorValido = formData.valor !== "" && !Number.isNaN(numeroValor);

  const valorLiquidoCalculado = valorValido
    ? Math.max(0, Math.round((numeroValor - contaInfo.taxaBoletoValor) * 100) / 100)
    : null;

  const taxaCobradaCalculada = valorValido && valorLiquidoCalculado !== null
    ? Math.round((numeroValor - valorLiquidoCalculado) * 100) / 100
    : null;

  const montarPayload = () => ({
    id: formData.id,
    categoria: formData.categoria,
    descricao: formData.descricao,
    valor: formData.valor,
    status: formData.status,
    vencimento: formData.vencimento,
    dataPagamento: formData.dataPagamento,
    inquilinoId: formData.inquilinoId || null,
    contratoId: formData.contratoId || undefined,
    // valorLiquido não vai no payload -- é sempre calculado pelo
    // backend a partir da conta de pagamento, nunca editável aqui.
    // Recorrência também não -- vira uma ação na própria linha da
    // receita, depois de criada (igual Enviar ao Banco).
    ...(inadimplenteNaCriacao && {
      classificarInadimplenciaNaCriacao: true,
      motivoInadimplencia: motivoInadimplenciaCriacao,
      observacaoInadimplencia: observacaoInadimplenciaCriacao,
      senhaConfirmacao: senhaInadimplenciaCriacao,
    }),
  });

  const executarSave = async (payload) => {

    setErro("");
    setSalvando(true);

    try {

      await onSave(payload);

    } finally {

      setSalvando(false);

    }

  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    // Trava clique duplo no "Salvar" -- sem isso, dois cliques rápidos
    // (ou uma rede lenta) mandavam duas receitas idênticas antes do
    // modal fechar.
    if (salvando) return;

    const exigidos = new Set([...obrigatorios, ...SEMPRE_OBRIGATORIOS]);

    // Nascer já como Pago sem a data de pagamento é o mesmo problema que
    // "Marcar Pago" tinha antes (ver ReceitaMarcarPagoModal.jsx) -- o
    // relatório de Recebido no Mês/Fluxo de Caixa usa essa data, não o
    // vencimento, pra decidir em que mês o valor entra. Obrigatório só
    // nesse caso, continua opcional pra Pendente/Atrasado (pedido do
    // usuário em 11/12/2026).
    if (formData.status === "PAGA" || formData.status === "PAGO") {
      exigidos.add("dataPagamento");
    }

    const faltando = obterCamposFaltando(CAMPOS, formData, exigidos, ROTULOS);

    if (faltando.length > 0) {
      setErro(mensagemCamposFaltando(faltando));
      return;
    }

    setErro("");

    if (!receitaEditando && inadimplenteNaCriacao) {

      if (!motivoInadimplenciaCriacao) {
        setErro("Selecione o motivo da inadimplência.");
        return;
      }

      if (!observacaoInadimplenciaCriacao.trim()) {
        setErro("Escreva a observação da inadimplência.");
        return;
      }

      if (!senhaInadimplenciaCriacao) {
        setErro("Digite sua senha pra confirmar a inadimplência.");
        return;
      }

    }

    const payload = montarPayload();

    // Pede motivo + senha em QUALQUER edição (pedido explícito, não só
    // quando o valor muda) -- criar uma receita nova continua sem essa
    // trava.
    if (receitaEditando) {
      setPayloadPendente(payload);
      setMotivoEdicaoValor("");
      setSenhaConfirmacao("");
      setErroConfirmacaoValor("");
      setConfirmandoValor(true);
      return;
    }

    await executarSave(payload);

  };

  const confirmarEdicaoValor = async (e) => {

    e.preventDefault();

    if (!motivoEdicaoValor.trim()) {
      setErroConfirmacaoValor("Digite o motivo da edição.");
      return;
    }

    if (!senhaConfirmacao) {
      setErroConfirmacaoValor("Digite sua senha pra confirmar.");
      return;
    }

    setErroConfirmacaoValor("");

    try {

      await executarSave({
        ...payloadPendente,
        motivoEdicaoValor,
        senhaConfirmacao,
      });

      setConfirmandoValor(false);
      setPayloadPendente(null);
      setSenhaConfirmacao("");

    } catch (err) {

      // Mantém o modal aberto -- senha errada ou motivo inválido é pra
      // corrigir e tentar de novo, sem perder os dados do formulário.
      setErroConfirmacaoValor(err.message || "Não foi possível confirmar a edição do valor.");

    }

  };

  const inputStyle =
    "border border-[var(--border-token)] bg-[var(--surface-2)] text-[var(--text)] rounded-xl p-3 w-full";

  const inputCalculadoStyle =
    "border border-[var(--border-token)] bg-[var(--surface-3)] text-[var(--text-muted)] rounded-xl p-3 w-full cursor-not-allowed";

  return (
    <>
    <form
      onSubmit={handleSubmit}
      noValidate
      className="space-y-6"
    >
      <h2 className="text-3xl font-bold text-[var(--text)]">
        {receitaEditando
          ? "Editar Receita"
          : "Nova Receita"}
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
            <option>Aluguel</option>
            <option>Multa</option>
            <option>Taxa</option>
            <option>Excedente</option>
            <option>Outros</option>
          </select>
        </div>

        <div>
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            Inquilino{obrigatorios.has("inquilinoId") && <span className="text-red-400"> *</span>}
          </label>
          <SelectBusca
            value={formData.inquilinoId}
            onChange={handleChangeInquilino}
            options={inquilinos.map((inq) => ({ id: inq.id, label: inq.nome }))}
            placeholder="Digite pra buscar um inquilino..."
            required={obrigatorios.has("inquilinoId")}
          />
          <p className="text-[10px] text-[var(--text-faint)] mt-1">
            Cobrança avulsa, sem inquilino cadastrado? Use Transações &gt; Nova Cobrança.
          </p>
        </div>

        <div>
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            Descrição<span className="ml-1 text-red-400">*</span>
          </label>
          <input
            name="descricao"
            placeholder="Descrição"
            value={formData.descricao}
            onChange={handleChange}
            className={inputStyle}
            required
          />
        </div>

        <div>
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            Valor cobrado<span className="ml-1 text-red-400">*</span>
          </label>
          <input
            name="valor"
            placeholder="Valor"
            value={formData.valor}
            onChange={handleChange}
            className={inputStyle}
            required
          />
          <p className="text-[10px] text-[var(--text-faint)] mt-1">
            O que o pagador vai pagar no boleto.
          </p>
        </div>

        <div>
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            Adicionar Excedente
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              inputMode="decimal"
              placeholder="Ex.: 50"
              value={excedenteValor}
              onChange={(e) => setExcedenteValor(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleSomarExcedente();
                }
              }}
              className={inputStyle}
            />
            <button
              type="button"
              onClick={handleSomarExcedente}
              className="shrink-0 px-4 rounded-xl border border-[var(--border-token)] text-[var(--text)] hover:bg-[var(--surface-3)]"
            >
              Somar
            </button>
          </div>
          <p className="text-[10px] text-[var(--text-faint)] mt-1">
            Soma no Valor cobrado ao lado (ex.: energia excedente). O inquilino paga o aluguel + esse valor no mesmo boleto.
          </p>
        </div>

        <div>
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            Valor a receber
          </label>
          <input
            disabled
            value={valorLiquidoCalculado !== null ? valorLiquidoCalculado : ""}
            placeholder="--"
            className={inputCalculadoStyle}
          />
          <p className="text-[10px] text-[var(--text-faint)] mt-1">
            Calculado sozinho -- não editável aqui.
          </p>
        </div>

        <div>
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            Taxa cobrada
          </label>
          <input
            disabled
            value={taxaCobradaCalculada !== null ? taxaCobradaCalculada : ""}
            placeholder="--"
            className={inputCalculadoStyle}
          />
          <p className="text-[10px] text-[var(--text-faint)] mt-1">
            {contaInfo.contaNome
              ? `Conta "${contaInfo.contaNome}" -- R$ ${contaInfo.taxaBoletoValor} de taxa de boleto.`
              : "Nenhuma conta de pagamento cadastrada ainda."}
          </p>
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
            <option value="PENDENTE">Pendente</option>
            <option value="PAGA">Pago</option>
            <option value="ATRASADA">Atrasado</option>
          </select>
        </div>

        <div>
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            Vencimento{obrigatorios.has("vencimento") && <span className="text-red-400"> *</span>}
          </label>
          <input
            type="date"
            name="vencimento"
            value={formData.vencimento}
            onChange={handleChange}
            required={obrigatorios.has("vencimento")}
            className={`${inputStyle} w-full`}
          />
        </div>

        <div>
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            Data de Pagamento
            {(obrigatorios.has("dataPagamento") || formData.status === "PAGA" || formData.status === "PAGO") && (
              <span className="text-red-400"> *</span>
            )}
          </label>
          <input
            type="date"
            name="dataPagamento"
            value={formData.dataPagamento}
            onChange={handleChange}
            required={obrigatorios.has("dataPagamento")}
            className={`${inputStyle} w-full`}
          />
        </div>

        <div>
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            Conta do boleto
          </label>
          <input
            disabled
            value={contaInfo.contaNome || "Conta padrão do sistema"}
            className={inputCalculadoStyle}
          />
          <p className="text-[10px] text-[var(--text-faint)] mt-1">
            Só pra conferir -- é onde o boleto dessa cobrança vai ser gerado.
          </p>
        </div>

      </div>

      {!receitaEditando && (

        <div className="rounded-xl border border-purple-500/30 bg-purple-500/5 p-5 space-y-4">

          <div className="flex items-center justify-between gap-4">

            <div>
              <p className="font-semibold text-[var(--text)]">
                Já nasce inadimplente
              </p>
              <p className="text-xs text-[var(--text-faint)] mt-0.5">
                Classifica essa cobrança como inadimplência assim que for criada -- ela já entra
                direto em /financeiro/inadimplentes, com o motivo escolhido abaixo.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setInadimplenteNaCriacao((atual) => !atual)}
              role="switch"
              aria-checked={inadimplenteNaCriacao}
              className={`
                shrink-0
                relative
                w-14 h-8
                rounded-full
                transition
                ${inadimplenteNaCriacao ? "bg-purple-500" : "bg-[var(--surface-3)]"}
              `}
            >
              <span
                className={`
                  absolute top-1
                  w-6 h-6
                  rounded-full
                  bg-white
                  transition-all
                  ${inadimplenteNaCriacao ? "left-7" : "left-1"}
                `}
              />
            </button>

          </div>

          {inadimplenteNaCriacao && (

            <div className="space-y-4 pt-2 border-t border-purple-500/20">

              <div>
                <label className="block text-xs text-[var(--text-faint)] mb-1.5">
                  Motivo<span className="ml-1 text-red-400">*</span>
                </label>
                <select
                  value={motivoInadimplenciaCriacao}
                  onChange={(e) => setMotivoInadimplenciaCriacao(e.target.value)}
                  className={inputStyle}
                >
                  <option value="">Selecione...</option>
                  <option value="ABANDONO">Abandono</option>
                  <option value="INADIMPLENCIA">Inadimplência</option>
                  <option value="QUEBRA_DO_INQUILINO">Quebra de Contrato</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-[var(--text-faint)] mb-1.5">
                  Observação<span className="ml-1 text-red-400">*</span>
                </label>
                <textarea
                  value={observacaoInadimplenciaCriacao}
                  onChange={(e) => setObservacaoInadimplenciaCriacao(e.target.value)}
                  placeholder="Detalhe o que aconteceu..."
                  className={`${inputStyle} min-h-[90px] resize-none`}
                />
              </div>

              <div>
                <label className="block text-xs text-[var(--text-faint)] mb-1.5">
                  Sua senha<span className="ml-1 text-red-400">*</span>
                </label>
                <input
                  type="password"
                  autoComplete="new-password"
                  value={senhaInadimplenciaCriacao}
                  onChange={(e) => setSenhaInadimplenciaCriacao(e.target.value)}
                  className={inputStyle}
                />
              </div>

            </div>

          )}

        </div>

      )}

      {erro && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-5 py-3 text-sm text-red-400">
          {erro}
        </div>
      )}

      <div className="flex justify-end">

        <button
          type="submit"
          disabled={salvando}
          className="
            bg-green-700
            text-[var(--text)]
            px-6
            py-3
            rounded-xl
            disabled:opacity-60
            disabled:cursor-not-allowed
          "
        >
          {salvando ? "Salvando..." : "Salvar"}
        </button>

      </div>

    </form>

    {confirmandoValor && (

      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">

        <form
          onSubmit={confirmarEdicaoValor}
          autoComplete="off"
          className="w-full max-w-md rounded-2xl border border-yellow-500/30 bg-[var(--surface)] p-7 space-y-5"
        >

          <h3 className="text-xl font-bold text-yellow-400">
            Confirmar edição
          </h3>

          <p className="text-sm text-[var(--text-muted)]">
            Você está editando "{receitaEditando?.descricao}"
            {(receitaEditando?.inquilino?.nome || receitaEditando?.contrato?.inquilino?.nome || receitaEditando?.pagadorNome) && (
              <> de <strong className="text-[var(--text)]">
                {receitaEditando.inquilino?.nome || receitaEditando.contrato?.inquilino?.nome || receitaEditando.pagadorNome}
              </strong></>
            )}
            . Digite o motivo e sua senha pra confirmar -- isso vai gerar um aviso pra equipe.
          </p>

          <div>
            <label className="block text-xs text-[var(--text-faint)] mb-1.5">
              Motivo da edição
            </label>
            <input
              type="text"
              name="motivoEdicaoReceita"
              autoComplete="off"
              autoFocus
              value={motivoEdicaoValor}
              onChange={(e) => setMotivoEdicaoValor(e.target.value)}
              placeholder="Ex.: corrigindo data errada, taxa, multa..."
              className="border border-[var(--border-token)] bg-[var(--surface-2)] text-[var(--text)] rounded-xl p-3 w-full"
            />
          </div>

          <div>
            <label className="block text-xs text-[var(--text-faint)] mb-1.5">
              Sua senha
            </label>
            <input
              type="password"
              name="senhaConfirmacaoEdicaoReceita"
              autoComplete="new-password"
              value={senhaConfirmacao}
              onChange={(e) => setSenhaConfirmacao(e.target.value)}
              className="border border-[var(--border-token)] bg-[var(--surface-2)] text-[var(--text)] rounded-xl p-3 w-full"
            />
          </div>

          {erroConfirmacaoValor && (
            <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-400">
              {erroConfirmacaoValor}
            </div>
          )}

          <div className="flex justify-end gap-3">

            <button
              type="button"
              onClick={() => {
                setConfirmandoValor(false);
                setPayloadPendente(null);
                setSenhaConfirmacao("");
              }}
              className="px-5 py-2.5 rounded-xl border border-[var(--border-token)] text-[var(--text-muted)]"
            >
              Cancelar
            </button>

            <button
              type="submit"
              disabled={salvando}
              className="px-5 py-2.5 rounded-xl bg-yellow-600 text-white font-semibold disabled:opacity-60"
            >
              {salvando ? "Confirmando..." : "Confirmar"}
            </button>

          </div>

        </form>

      </div>

    )}
    </>
  );
}
