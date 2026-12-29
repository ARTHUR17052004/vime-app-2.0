/* eslint-disable react-hooks/set-state-in-effect */

"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

import MainLayout from "../components/layout/MainLayout";

import { ReceitaService, DespesaService } from "@/services/financeiro.service";
import { AsaasService } from "@/services/asaas.service";
import { UnidadeService } from "@/services/unidades.service";
import { ContaPagamentoService } from "@/services/contaPagamento.service";

import FadeIn from "../components/ui/FadeIn";

import FinanceiroModal from "../components/financeiro/FinanceiroModal";

import ReceitaForm from "../components/financeiro/ReceitaForm";
import DespesaForm from "../components/financeiro/DespesaForm";

import FinanceiroRelatorios from "../components/financeiro/FinanceiroRelatorios";
import FinanceiroInadimplencia from "../components/financeiro/FinanceiroInadimplencia";
import FinanceiroFluxoCaixa from "../components/financeiro/FinanceiroFluxoCaixa";
import FinanceiroProximosVencimentos from "../components/financeiro/FinanceiroProximosVencimentos";
import Page from "../components/ui/Page";
import PageContainer from "../components/ui/PageContainer";

import FinanceiroStats from "../components/financeiro/FinanceiroStats";
import FinanceiroTabs from "../components/financeiro/FinanceiroTabs";
import FinanceiroReceitas from "../components/financeiro/FinanceiroReceitas";
import FinanceiroDespesas from "../components/financeiro/FinanceiroDespesas";
import FinanceiroAsaas from "../components/financeiro/FinanceiroAsaas";
import PageHeader from "../components/ui/PageHeader";
import Button from "../components/ui/Button";
import SemPermissao from "../components/ui/SemPermissao";
import ResidenciaFiltro from "../components/common/ResidenciaFiltro";
import SearchInput from "../components/common/SearchInput";

import { usePermissao } from "../../hooks/usePermissao";
import { socket } from "../../services/socket";
import { receitaCombinaComFiltro } from "../../utils/statusReceita";
import { arredondarCentavos } from "../../utils/dinheiro";

// Colar um nome (de uma tabela, PDF etc.) às vezes traz espaço não-
// quebrável ( ) ou espaço duplo junto -- visualmente igual a um
// espaço normal, mas não bate com o texto buscado (que só tem espaço
// normal), e a busca dava "nenhuma receita cadastrada" mesmo com a
// pessoa certa na lista. Troca tudo por espaço normal e tira
// sobra/pontas antes de comparar.
import { normalizarBusca } from "../../utils/busca";

export default function FinanceiroPage() {
  return (
    <Suspense fallback={null}>
      <FinanceiroPageConteudo />
    </Suspense>
  );
}

// useSearchParams() (lido aqui pra pré-aplicar o filtro que vem do
// VIME Insights) só funciona dentro de um Suspense -- sem isso o build
// de produção do Next recusa gerar a página.
function FinanceiroPageConteudo() {
  const podeVisualizar = usePermissao("financeiro.visualizar");
  const podeEditar = usePermissao("financeiro.editar");

  const [receitas, setReceitas] = useState([]);
  const [despesas, setDespesas] = useState([]);

  const [modalOpen, setModalOpen] = useState(false);

  const [tipoModal, setTipoModal] =
    useState("receita");

  const [carregado, setCarregado] =
    useState(false);

  // Sem isso, uma falha ao buscar (ex.: soluço de conexão com o banco)
  // deixava a tela inteira zerada sem nenhum aviso -- parecia que o
  // locador não tinha receita nenhuma cadastrada (ver bug de 10/11/2026).
  const [erroCarregamento, setErroCarregamento] =
    useState(false);

  const [abaSelecionada, setAbaSelecionada] =
    useState("visao-geral");

  const [search, setSearch] =
    useState("");

  const [residenciaSelecionada, setResidenciaSelecionada] =
    useState("");

  // Só pro título do relatório (PDF/Excel) -- ResidenciaFiltro busca a
  // própria lista internamente e não a expõe, então busca de novo aqui
  // só pra resolver o id escolhido num nome.
  const [residencias, setResidencias] =
    useState([]);

  useEffect(() => {

    async function carregarResidencias() {
      try {
        const resposta = await UnidadeService.listar();
        setResidencias(Array.isArray(resposta) ? resposta : resposta.data || []);
      } catch (err) {
        console.error("Erro ao carregar residências:", err);
      }
    }

    carregarResidencias();

  }, []);

  const nomeResidenciaSelecionada = residencias.find(
    (r) => r.id === residenciaSelecionada
  )?.nome;

  const [ordenacao, setOrdenacao] =
    useState("vencimento-proximo");

  // Por padrão, sempre o mês atual inteiro (dia 1 até o último dia) --
  // recalculado toda vez que a tela abre, então troca sozinho quando o
  // mês vira. Usuário ainda pode mudar (ou "Limpar") pra ver outro
  // período. SEM o "até" aqui, uma cobrança já emitida de antemão pro
  // mês seguinte (ex.: recorrência gerada com alguns dias de
  // antecedência) entrava nos cards de totais do mês atual antes da
  // hora -- só deve contar no mês do vencimento dela.
  const [dataDe, setDataDe] = useState(() => {
    const agora = new Date();
    const mes = String(agora.getMonth() + 1).padStart(2, "0");
    return `${agora.getFullYear()}-${mes}-01`;
  });

  const [dataAte, setDataAte] = useState(() => {
    const agora = new Date();
    const ultimoDia = new Date(agora.getFullYear(), agora.getMonth() + 1, 0);
    const mes = String(ultimoDia.getMonth() + 1).padStart(2, "0");
    const dia = String(ultimoDia.getDate()).padStart(2, "0");
    return `${ultimoDia.getFullYear()}-${mes}-${dia}`;
  });

  // Mesmo cálculo dos valores iniciais de dataDe/dataAte acima -- usado
  // só pra saber se o usuário mexeu no período (mês corrente é o
  // padrão "sem filtro", não conta como filtro ativo no aviso dos
  // cards -- ver FinanceiroResumo.jsx).
  const dataDePadrao = (() => {
    const agora = new Date();
    const mes = String(agora.getMonth() + 1).padStart(2, "0");
    return `${agora.getFullYear()}-${mes}-01`;
  })();

  const dataAtePadrao = (() => {
    const agora = new Date();
    const ultimoDia = new Date(agora.getFullYear(), agora.getMonth() + 1, 0);
    const mes = String(ultimoDia.getMonth() + 1).padStart(2, "0");
    const dia = String(ultimoDia.getDate()).padStart(2, "0");
    return `${ultimoDia.getFullYear()}-${mes}-${dia}`;
  })();

  const [statusFiltro, setStatusFiltro] = useState("");

  const [contas, setContas] = useState([]);
  const [contaFiltro, setContaFiltro] = useState("");

  const [enviandoLote, setEnviandoLote] = useState(false);

  useEffect(() => {

    async function carregarContas() {
      try {
        const resposta = await ContaPagamentoService.listar();
        setContas(Array.isArray(resposta) ? resposta : resposta.data || []);
      } catch (err) {
        console.error("Erro ao carregar contas:", err);
      }
    }

    carregarContas();

  }, []);

  // Chegou aqui vindo do VIME Insights (ex.: "12 cobranças atrasadas"
  // -> clica -> abre direto filtrado)? Lê os parâmetros da URL uma vez,
  // na entrada, e já pré-aplica aba/status/período -- sem isso o clique
  // no indicador levaria só até a tela, sem o filtro de verdade.
  const searchParams = useSearchParams();

  useEffect(() => {

    const aba = searchParams.get("aba");
    const status = searchParams.get("status");
    const de = searchParams.get("de");
    const ate = searchParams.get("ate");

    if (aba) setAbaSelecionada(aba);
    if (status) setStatusFiltro(status);

    if (de) setDataDe(de);
    if (ate) setDataAte(ate);

    // Veio um status pelo link mas SEM período junto (ex.: card
    // "Vencimentos" do Dashboard mobile)? Limpa o período em vez de
    // deixar o padrão (mês atual inteiro) -- senão uma cobrança
    // atrasada com vencimento de um mês anterior (o caso mais comum de
    // "atrasada") fica escondida pelo filtro de data, e a tela abre
    // "sem mostrar nada" mesmo tendo atraso de verdade no sistema. Bug
    // real reportado em 01/12/2026.
    if (status && !de && !ate) {
      setDataDe("");
      setDataAte("");
    }

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const carregar = useCallback(async () => {

    try {

      const [receitasResp, despesasResp] = await Promise.all([
        ReceitaService.listar(),
        DespesaService.listar(),
      ]);

      setReceitas(
        Array.isArray(receitasResp) ? receitasResp : receitasResp.data || []
      );

      setDespesas(
        Array.isArray(despesasResp) ? despesasResp : despesasResp.data || []
      );

      setErroCarregamento(false);

    } catch (err) {

      console.error("Erro ao carregar dados financeiros:", err);

      setErroCarregamento(true);

    } finally {

      setCarregado(true);

    }

  }, []);

  useEffect(() => {

    carregar();

    // Receita/despesa pode mudar sozinha (banco confirmando pagamento,
    // job de vencimento, OU outra guia/usuário criando e editando) sem
    // ninguém mexer nesta tela -- sem isso, só aparecia atualizado
    // depois de dar F5.
    function aoAtualizar(evento) {
      if (evento?.tipo === "receita" || evento?.tipo === "despesa") {
        carregar();
      }
    }

    socket.on("dados:atualizados", aoAtualizar);

    return () => {
      socket.off("dados:atualizados", aoAtualizar);
    };

  }, [carregar]);

  const salvarReceita = async (dados) => {

    // "Já nasce inadimplente" (ReceitaForm) -- cria normal e, se marcado,
    // já classifica em seguida reaproveitando o MESMO endpoint sensível
    // (senha+motivo+observação) do botão "Inadimplência" dos 3 pontinhos,
    // só separados do payload de criação antes de mandar pro backend
    // (campos extras quebrariam o create). Pedido do usuário em 26/11/2026.
    const {
      classificarInadimplenciaNaCriacao,
      motivoInadimplencia,
      observacaoInadimplencia,
      senhaConfirmacao,
      ...payloadCriacao
    } = dados;

    let receitaCriada;

    try {

      const criado = await ReceitaService.criar(payloadCriacao);
      receitaCriada = criado.data || criado;

    } catch (err) {

      alert(err.message || "Erro ao salvar receita.");
      return;

    }

    if (classificarInadimplenciaNaCriacao) {

      try {

        await ReceitaService.classificarInadimplencia(receitaCriada.id, {
          motivoInadimplencia,
          observacaoInadimplencia,
          senhaConfirmacao,
        });

      } catch (err) {

        // A receita já foi criada de verdade -- só a classificação
        // falhou (ex.: senha errada). Avisa claro pra não parecer que
        // nada foi salvo; classificar manualmente depois continua
        // disponível nos 3 pontinhos.
        alert(
          `Receita criada, mas não foi possível classificar como inadimplência: ${err.message || "erro desconhecido"}. Classifique manualmente pelos 3 pontinhos da lista.`
        );

      }

    }

    await carregar();

    setModalOpen(false);

  };

  const salvarDespesa = async (dados) => {

    try {

      await DespesaService.criar(dados);

      await carregar();

      setModalOpen(false);

    } catch (err) {

      alert(err.message || "Erro ao salvar despesa.");

    }

  };

  // Confirmação de verdade (motivo + senha) já acontece no
  // ReceitaExcluirModal antes de chamar isto aqui -- sem o
  // window.confirm de antes, que virou redundante. Precisa deixar o
  // erro subir (não só alert) pra ele ficar mostrado dentro do modal
  // em vez de fechar como se tivesse dado certo.
  const excluirReceita = async (id, dados) => {

    try {

      const resposta = await ReceitaService.excluir(id, dados);

      await carregar();

      // Excluir aqui tenta cancelar a cobrança de verdade no banco
      // também (ver gatewayPagamentoService.cancelarNoBanco) -- se não
      // conseguiu, a exclusão em si já aconteceu (não trava por isso),
      // mas precisa avisar: o boleto pode continuar válido lá fora.
      const banco = resposta?.cancelamentoBanco;
      if (banco?.tentou && !banco.success) {
        alert(banco.mensagem || "Receita removida aqui, mas não foi possível cancelar no banco. Cancele manualmente.");
      }

    } catch (err) {

      throw err;

    }

  };

  const excluirDespesa = async (id) => {

    if (!window.confirm("Excluir despesa?"))
      return;

    try {

      await DespesaService.excluir(id);

      await carregar();

    } catch (err) {

      alert(err.message || "Erro ao excluir despesa.");

    }

  };

  const atualizarReceita = async (
    id,
    novosDados
  ) => {

    try {

      await ReceitaService.atualizar(id, novosDados);

      await carregar();

    } catch (err) {

      alert(err.message || "Erro ao atualizar receita.");

      // Repassa pra quem chamou (ex.: o modal de edição com a trava de
      // senha pra mudar o valor) saber que falhou e não fechar sozinho
      // como se tivesse dado certo.
      throw err;

    }

  };

  const atualizarDespesa = async (
    id,
    novosDados
  ) => {

    try {

      await DespesaService.atualizar(id, novosDados);

      await carregar();

    } catch (err) {

      alert(err.message || "Erro ao atualizar despesa.");

    }

  };

  const fixarReceita = async (id, fixado) => {

    try {

      await ReceitaService.atualizar(id, { fixado });

      await carregar();

    } catch (err) {

      alert(err.message || "Erro ao fixar receita.");

    }

  };

  const arquivarReceita = async (id, arquivadaNoHistorico) => {

    try {

      await ReceitaService.atualizar(id, { arquivadaNoHistorico });

      await carregar();

    } catch (err) {

      alert(err.message || "Erro ao mover receita pro histórico.");

    }

  };

  const toggleRecorrenteReceita = async (id, recorrente) => {

    try {

      await ReceitaService.atualizar(id, { recorrente });

      await carregar();

    } catch (err) {

      alert(err.message || "Erro ao atualizar a recorrência.");

    }

  };

  const fixarDespesa = async (id, fixado) => {

    try {

      await DespesaService.atualizar(id, { fixado });

      await carregar();

    } catch (err) {

      alert(err.message || "Erro ao fixar despesa.");

    }

  };

  const enviarSerasa = async (id, dados) => {

    try {

      await ReceitaService.enviarSerasa(id, dados);

      await carregar();

    } catch (err) {

      throw err;

    }

  };

  const removerSerasa = async (id) => {

    try {

      await ReceitaService.removerSerasa(id);

      await carregar();

    } catch (err) {

      alert(err.message || "Erro ao remover do Serasa.");

    }

  };

  const marcarReceitaComoPaga = async (id, dataPagamento) => {

    try {

      await ReceitaService.atualizar(id, {
        status: "PAGA",
        // "YYYY-MM-DD" escolhida no popup (ReceitaMarcarPagoModal) --
        // mesmo formato que ReceitaForm já manda pra esse campo, sem
        // vírgula de horário embutida. Sem data escolhida (chamada
        // antiga), cai em hoje.
        dataPagamento: dataPagamento || new Date().toISOString().split("T")[0],
      });

      await carregar();

    } catch (err) {

      throw err;

    }

  };

  // A rota é "/asaas/transacoes/:id/enviar" por causa do nome antigo,
  // mas resolve o gateway certo pra cada receita (BB, EFI, BRB ou
  // Asaas, conforme a conta vinculada à kitnet/locador) -- é o mesmo
  // caminho de envio usado em todo o sistema.
  const enviarCobranca = async (id) => {

    try {

      await AsaasService.enviarCobranca(id);

      await carregar();

    } catch (err) {

      alert(err.message || "Erro ao enviar cobrança ao banco.");

    }

  };

  // Envio em lote -- veio de Transações (ver asaas-transacoes/page.js),
  // de propósito trazido pra cá: quem edita/lança a receita é o
  // Financeiro, então disparar as pendentes em massa também fica aqui.
  // Transações virou só um painel de acompanhamento, sem ações.
  const enviarCobrancasSelecionadas = async (ids) => {

    setEnviandoLote(true);

    let sucesso = 0;
    let falha = 0;
    // Conta quantas foram pra cada banco, pra confirmar no resumo final.
    const porBanco = {};

    for (const id of ids) {

      try {

        const resposta = await AsaasService.enviarCobranca(id);

        if (resposta.success === false) {
          falha++;
          continue;
        }

        sucesso++;

        // Resumo mostrava só "Banco do Brasil" ou "Asaas" (ternário
        // binário) -- qualquer outro provider (EFI, BRB) caía errado no
        // "Asaas" mesmo sem ter ido pra lá. Bug relatado pelo usuário em
        // 02/12/2026: lote da VIME I foi corretamente BB + EFI, mas o
        // resumo mostrou BB + Asaas.
        const NOME_BANCO = {
          BB: "Banco do Brasil",
          ASAAS: "Asaas",
          EFI: "EFÍ",
          BRB: "BRB",
        };
        const banco = NOME_BANCO[resposta.data?.gatewayProvider] || resposta.data?.gatewayProvider || "banco não identificado";
        porBanco[banco] = (porBanco[banco] || 0) + 1;

      } catch (error) {
        console.error(`Erro ao enviar cobrança ${id}:`, error);
        falha++;
      }

    }

    setEnviandoLote(false);

    await carregar();

    const resumoBancos = Object.entries(porBanco)
      .map(([banco, qtd]) => `${qtd} pro ${banco}`)
      .join(", ");

    alert(
      falha > 0
        ? `${sucesso} cobrança(s) enviada(s)${resumoBancos ? ` (${resumoBancos})` : ""}. ${falha} falharam (confira o status delas na lista).`
        : `${sucesso} cobrança(s) enviada(s) com sucesso${resumoBancos ? ` -- ${resumoBancos}` : ""}.`
    );

  };

  const dentroDoIntervalo = (data) => {

    if (!dataDe && !dataAte) return true;
    if (!data) return false;

    const valor = new Date(data).getTime();

    if (dataDe && valor < new Date(dataDe).getTime()) return false;
    if (dataAte && valor > new Date(dataAte).getTime() + 86399999) return false;

    return true;

  };

  const COMPARADORES_FINANCEIRO = {
    "vencimento-proximo": (a, b) => new Date(a.vencimento || 0) - new Date(b.vencimento || 0),
    "vencimento-distante": (a, b) => new Date(b.vencimento || 0) - new Date(a.vencimento || 0),
    "valor-maior": (a, b) => (b.valor || 0) - (a.valor || 0),
    "valor-menor": (a, b) => (a.valor || 0) - (b.valor || 0),
    "status": (a, b) => (a.status || "").localeCompare(b.status || "", "pt-BR"),
    // Sem data (nunca enviada) sempre por último, nos dois sentidos --
    // "mais recente" não pode misturar com "nunca enviada" no topo.
    "enviada-recente": (a, b) => {
      if (!a.cobrancaEnviadaEm && !b.cobrancaEnviadaEm) return 0;
      if (!a.cobrancaEnviadaEm) return 1;
      if (!b.cobrancaEnviadaEm) return -1;
      return new Date(b.cobrancaEnviadaEm) - new Date(a.cobrancaEnviadaEm);
    },
    "enviada-antiga": (a, b) => {
      if (!a.cobrancaEnviadaEm && !b.cobrancaEnviadaEm) return 0;
      if (!a.cobrancaEnviadaEm) return 1;
      if (!b.cobrancaEnviadaEm) return -1;
      return new Date(a.cobrancaEnviadaEm) - new Date(b.cobrancaEnviadaEm);
    },
    // Kitnet.numero é string ("01", "02"...), por isso a comparação
    // numérica (localeCompare com numeric:true) -- senão "11" vem antes
    // de "3" (ordem de texto). Agrupa por Residência primeiro, pra não
    // misturar kitnet 3 da VIME I com kitnet 3 da VIME II quando o
    // filtro de Residência está em "Todas".
    "kitnet": (a, b) => {
      const unidadeA = a.contrato?.unidade?.nome || a.inquilino?.kitnet?.unidade?.nome || "";
      const unidadeB = b.contrato?.unidade?.nome || b.inquilino?.kitnet?.unidade?.nome || "";
      const porResidencia = unidadeA.localeCompare(unidadeB, "pt-BR");
      if (porResidencia !== 0) return porResidencia;

      const numeroA = a.contrato?.kitnet?.numero ?? a.inquilino?.kitnet?.numero ?? "";
      const numeroB = b.contrato?.kitnet?.numero ?? b.inquilino?.kitnet?.numero ?? "";
      return String(numeroA).localeCompare(String(numeroB), undefined, { numeric: true, sensitivity: "base" });
    },
  };

  const ordenarFinanceiro = COMPARADORES_FINANCEIRO[ordenacao] || COMPARADORES_FINANCEIRO["vencimento-proximo"];

  // Enviada pro histórico some só da LISTA de Receitas (ver abaixo,
  // receitasListaVisivel) -- continua contando nos cards de totais e
  // no Fluxo de Caixa/Relatórios normalmente, porque o dinheiro foi
  // emitido/pago de verdade nesse mês. "Histórico" é só organização da
  // lista, nunca deixa de contabilizar nada.
  const receitasHistorico = receitas.filter((item) => item.arquivadaNoHistorico);

  // Classificada (botão Inadimplência) sai do Financeiro normal e só
  // aparece aqui -- aba Inadimplentes, mesma ideia do Histórico acima.
  const receitasInadimplentes = receitas.filter((item) => item.classificacaoInadimplencia);

  const receitasFiltradas = receitas.filter((item) => {

    // A maioria das receitas é lançada só com Inquilino, sem Contrato
    // nenhum vinculado (ver kitnetOcupacao/contratoService) -- olhar só
    // item.contrato escondia (quase) tudo ao filtrar por residência.
    const unidadeIdDaReceita = item.contrato?.unidadeId || item.inquilino?.kitnet?.unidadeId || null;
    const nomeUnidadeDaReceita = item.contrato?.unidade?.nome || item.inquilino?.kitnet?.unidade?.nome || "";
    const nomeKitnetDaReceita = item.contrato?.kitnet?.nome || item.inquilino?.kitnet?.nome || "";

    const texto = normalizarBusca(`
      ${item.descricao || ""}
      ${item.inquilino?.nome || item.contrato?.inquilino?.nome || item.pagadorNome || ""}
      ${nomeUnidadeDaReceita}
      ${nomeKitnetDaReceita}
    `);

    if (!texto.includes(normalizarBusca(search))) return false;

    if (
      residenciaSelecionada &&
      unidadeIdDaReceita !== residenciaSelecionada
    )
      return false;

    // receitaCombinaComFiltro checa cada opção à parte (uma receita
    // Atrasada que já teve o corte realizado bate em "Atrasada" E em
    // "Corte de Água e Energia" ao mesmo tempo -- os selos empilham na
    // lista, o filtro não pode tratar como categorias que se excluem,
    // ver statusReceita.js).
    if (statusFiltro && !receitaCombinaComFiltro(item, statusFiltro)) {
      return false;
    }

    if (contaFiltro && item.contaPagamentoId !== contaFiltro) return false;

    if (!dentroDoIntervalo(item.vencimento)) return false;

    return true;

  }).sort(
    (a, b) => (b.fixado ? 1 : 0) - (a.fixado ? 1 : 0) || ordenarFinanceiro(a, b)
  );

  // Só pra exibição na lista de Receitas (Visão Geral e aba Receitas) --
  // os cards de totais e os outros painéis usam receitasFiltradas
  // direto, arquivada ou não. Cancelada também some da lista por
  // padrão (não polui a tela com cobrança que não vale mais, ex.:
  // duplicata cancelada depois do apagão de 11/2026) -- só aparece se
  // o usuário escolher "Cancelada" no filtro de Status de propósito.
  const receitasListaVisivel = receitasFiltradas.filter(
    (item) =>
      !item.arquivadaNoHistorico &&
      (statusFiltro === "CANCELADA" || item.status !== "CANCELADA") &&
      // Classificada (botão Inadimplência) sai da lista normal e só
      // aparece em /financeiro/inadimplentes -- mesma ideia da Cancelada
      // acima, pedido do usuário em 18/11/2026.
      !item.classificacaoInadimplencia
  );

  const despesasFiltradas = despesas.filter((item) => {

    const texto = normalizarBusca(`
      ${item.descricao || ""}
      ${item.categoria || ""}
      ${item.fornecedor || ""}
    `);

    if (!texto.includes(normalizarBusca(search))) return false;

    if (
      residenciaSelecionada &&
      item.unidadeId !== residenciaSelecionada
    )
      return false;

    if (contaFiltro && item.contaPagamentoId !== contaFiltro) return false;

    if (!dentroDoIntervalo(item.vencimento)) return false;

    return true;

  }).sort(
    (a, b) => (b.fixado ? 1 : 0) - (a.fixado ? 1 : 0) || ordenarFinanceiro(a, b)
  );

  // Os 4 cards do topo seguem o MESMO filtro da tabela abaixo (busca,
  // status, residência, período) -- antes somavam tudo que já foi
  // cadastrado, sem nenhum filtro, e dava a impressão de número
  // errado quando a tabela estava filtrada por um período menor.
  // CANCELADA nunca entra -- não é "receita prevista" nenhuma, é uma
  // cobrança que não vale mais (ex.: duplicata cancelada depois do
  // apagão de 11/2026).
  const receitaPrevista = arredondarCentavos(
    receitasFiltradas
      .filter((item) => item.status !== "CANCELADA")
      .reduce(
        (total, item) =>
          total + Number(item.valor || 0),
        0
      )
  );

  const totalDespesas = arredondarCentavos(
    despesasFiltradas.reduce(
      (total, item) =>
        total + Number(item.valor || 0),
      0
    )
  );

  // Diferente de "Receita Prevista" (que soma tudo, pago ou não) --
  // isso aqui é o que REALMENTE entrou/saiu da conta: só receita
  // já PAGA (e no valor líquido, depois da taxa de boleto -- não é
  // lucro o que o banco descontou) menos só despesa já PAGA. Pendente,
  // atrasada e taxa de boleto não contam, de propósito.
  const lucroLiquido = arredondarCentavos(
    receitasFiltradas
      .filter((item) => item.status === "PAGO" || item.status === "PAGA")
      .reduce((total, item) => total + Number(item.valorLiquido ?? item.valor ?? 0), 0)
    -
    despesasFiltradas
      .filter((item) => item.status === "PAGO" || item.status === "PAGA")
      .reduce((total, item) => total + Number(item.valor || 0), 0)
  );

  const estaVencido = (item) =>
    item.vencimento &&
    item.vencimento.slice(0, 10) < new Date().toISOString().split("T")[0] &&
    item.status !== "PAGO" &&
    item.status !== "PAGA" &&
    item.status !== "CANCELADA";

  const vencidos = arredondarCentavos(
    [...receitasFiltradas, ...despesasFiltradas]
      .filter(estaVencido)
      .reduce((total, item) => total + Number(item.valor || 0), 0)
  );

  // Independente dos filtros da tela (busca, período, status) --
  // sempre o mês corrente de verdade, pela data de CRÉDITO (quando o
  // dinheiro caiu na conta), não a de pagamento -- no BB a compensação
  // do boleto pode cair no mês seguinte (pagou dia 30, só compensou dia
  // 01). Sem dataCredito confirmada ainda, cai pra dataPagamento mesmo
  // (Pix/Asaas sempre iguais). Pedido do usuário em 11/12/2026, mesmo
  // ajuste em contaPagamentoService.recebidoDoMes/dashboardService/
  // insightsService no backend. Zera sozinho todo dia 1. Usa `receitas`
  // cru (não `receitasFiltradas`), senão um filtro de período aplicado
  // na tela esconderia esse card também.
  const recebidoNoMes = (() => {

    const agora = new Date();
    const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1);
    const inicioProximoMes = new Date(agora.getFullYear(), agora.getMonth() + 1, 1);

    return arredondarCentavos(
      receitas
        .filter((item) => (item.status === "PAGO" || item.status === "PAGA") && (item.dataCredito || item.dataPagamento))
        .filter((item) => {
          const dataEfetiva = new Date(item.dataCredito || item.dataPagamento);
          return dataEfetiva >= inicioMes && dataEfetiva < inicioProximoMes;
        })
        .reduce((total, item) => total + Number(item.valorLiquido ?? item.valor ?? 0), 0)
    );

  })();

  // Só das pagas -- taxa de boleto de uma cobrança ainda pendente
  // nunca "aconteceu" de verdade (pode nem chegar a ser paga, cair
  // vencida, etc). Sem valorLiquido preenchido, não entra na conta
  // (nunca assume uma taxa que não foi calculada).
  const taxasBoleto = arredondarCentavos(
    receitasFiltradas
      .filter((item) => (item.status === "PAGO" || item.status === "PAGA") && item.valorLiquido != null)
      .reduce((total, item) => total + (Number(item.valor) - Number(item.valorLiquido)), 0)
  );

  const limparFiltros = () => {
    setSearch("");
    setResidenciaSelecionada("");
    setDataDe("");
    setDataAte("");
    setStatusFiltro("");
    setContaFiltro("");
    setOrdenacao("vencimento-proximo");
  };

 if (!podeVisualizar) {
    return <SemPermissao />;
  }

 if (!carregado) {
    return (
      <MainLayout>
        <div className="py-32 text-center text-[var(--text-subtle)]">
          Carregando dados financeiros...
        </div>
      </MainLayout>
    );
  }

 return (
  <MainLayout>

    <Page>

  <PageContainer>

    <FadeIn>
      <PageHeader
        title="Financeiro"
        subtitle="Gerencie receitas, despesas e o fluxo de caixa do sistema."
        count={receitas.length}
        countLabel="receita(s) cadastrada(s)"
        actions={
          podeEditar && (
            <>
              <Button
                variant="secondary"
                onClick={() => {
                  setTipoModal("despesa");
                  setModalOpen(true);
                }}
              >
                + Nova Despesa
              </Button>

              <Button
                onClick={() => {
                  setTipoModal("receita");
                  setModalOpen(true);
                }}
              >
                + Nova Receita
              </Button>
            </>
          )
        }
      />
    </FadeIn>

    {erroCarregamento && (
      <FadeIn>
        <div className="mt-4 rounded-2xl border border-red-500/30 bg-red-500/10 px-5 py-4 text-sm text-red-300">
          Não foi possível carregar os dados financeiros agora (os números abaixo podem estar incompletos ou zerados). Tente recarregar a página em alguns instantes.
        </div>
      </FadeIn>
    )}

    <FadeIn delay={0.10}>
      <FinanceiroStats
        receitaPrevista={receitaPrevista}
        totalDespesas={totalDespesas}
        vencidos={vencidos}
        lucroLiquido={lucroLiquido}
        taxasBoleto={taxasBoleto}
        recebidoNoMes={recebidoNoMes}
        filtroAtivo={Boolean(
          search ||
          residenciaSelecionada ||
          statusFiltro ||
          contaFiltro ||
          dataDe !== dataDePadrao ||
          dataAte !== dataAtePadrao
        )}
      />
    </FadeIn>

    <FadeIn delay={0.20}>
      <div className="mt-8 bg-[var(--surface)] backdrop-blur-[24px] rounded-2xl border border-[var(--border-token)] p-6">

        <div className="mb-6">

          <h2 className="text-xl font-bold text-[var(--text)]">
            Filtros
          </h2>

          <p className="text-[var(--text-subtle)] mt-1">
            Localize rapidamente qualquer receita ou despesa.
          </p>

        </div>

        <div className="mb-5">
          <label className="block text-xs text-[var(--text-faint)] mb-1.5">
            Pesquisar
          </label>
          <SearchInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Descrição, inquilino, kitnet..."
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-4">

          <div>
            <label className="block text-xs text-[var(--text-faint)] mb-1.5">
              Residência
            </label>
            <ResidenciaFiltro
              compact
              value={residenciaSelecionada}
              onChange={setResidenciaSelecionada}
            />
          </div>

          <div>
            <label className="block text-xs text-[var(--text-faint)] mb-1.5">
              Data de
            </label>
            <input
              type="date"
              value={dataDe}
              onChange={(e) => setDataDe(e.target.value)}
              className="w-full h-11 border border-[var(--border-token)] bg-[var(--surface-2)] text-[var(--text)] rounded-xl px-3 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs text-[var(--text-faint)] mb-1.5">
              até
            </label>
            <input
              type="date"
              value={dataAte}
              onChange={(e) => setDataAte(e.target.value)}
              className="w-full h-11 border border-[var(--border-token)] bg-[var(--surface-2)] text-[var(--text)] rounded-xl px-3 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs text-[var(--text-faint)] mb-1.5">
              Status
            </label>
            <select
              value={statusFiltro}
              onChange={(e) => setStatusFiltro(e.target.value)}
              className="w-full h-11 border border-[var(--border-token)] bg-[var(--surface-2)] text-[var(--text)] rounded-xl px-3 text-sm"
            >
              <option value="" className="bg-[#1b2430]">Todos</option>
              <option value="PENDENTE" className="bg-[#1b2430]">Pendente</option>
              <option value="EM_ABERTO" className="bg-[#1b2430]">Em Aberto</option>
              <option value="ATRASADA" className="bg-[#1b2430]">Atrasada</option>
              <option value="CORTE_AGUA_ENERGIA" className="bg-[#1b2430]">Corte de Água e Energia</option>
              <option value="FECHAR_PORTA" className="bg-[#1b2430]">Porta Fechada com Grade</option>
              <option value="ESVAZIAR_KITNET" className="bg-[#1b2430]">Desocupação de Imóvel</option>
              <option value="NAO_ENVIADA" className="bg-[#1b2430]">Não enviada ao banco</option>
              <option value="PAGA" className="bg-[#1b2430]">Paga</option>
              <option value="CANCELADA" className="bg-[#1b2430]">Cancelada</option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-[var(--text-faint)] mb-1.5">
              Conta
            </label>
            <select
              value={contaFiltro}
              onChange={(e) => setContaFiltro(e.target.value)}
              className="w-full h-11 border border-[var(--border-token)] bg-[var(--surface-2)] text-[var(--text)] rounded-xl px-3 text-sm"
            >
              <option value="" className="bg-[#1b2430]">Todas</option>
              {contas.map((conta) => (
                <option key={conta.id} value={conta.id} className="bg-[#1b2430]">
                  {conta.nome}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end">
            <button
              type="button"
              onClick={limparFiltros}
              className="
                w-full
                h-11
                border
                border-[var(--border-token)]
                text-[var(--text-1)]
                hover:bg-[var(--surface-2)]
                rounded-xl
                text-sm
              "
            >
              Limpar filtros
            </button>
          </div>

        </div>

      </div>
    </FadeIn>

    <FadeIn delay={0.25}>
      <FinanceiroTabs
        abaSelecionada={abaSelecionada}
        setAbaSelecionada={setAbaSelecionada}
      />
    </FadeIn>

    <FadeIn delay={0.30}>

    {abaSelecionada === "visao-geral" && (
      <div className="space-y-8">

        <FinanceiroReceitas
          receitas={receitasListaVisivel}
          contas={contas}
          ordenacao={ordenacao}
          onOrdenar={setOrdenacao}
          onDelete={excluirReceita}
          onUpdate={atualizarReceita}
          onMarcarPago={marcarReceitaComoPaga}
          onEnviarCobranca={enviarCobranca}
          onEnviarSelecionadas={enviarCobrancasSelecionadas}
          enviandoLote={enviandoLote}
          onFixar={fixarReceita}
          onToggleRecorrente={toggleRecorrenteReceita}
          onArquivar={arquivarReceita}
          onEnviarSerasa={enviarSerasa}
          onRemoverSerasa={removerSerasa}
          onNovo={() => {
            setTipoModal("receita");
            setModalOpen(true);
          }}
        />

        <FinanceiroDespesas
          despesas={despesasFiltradas}
          contas={contas}
          ordenacao={ordenacao}
          onOrdenar={setOrdenacao}
          onDelete={excluirDespesa}
          onUpdate={atualizarDespesa}
          onFixar={fixarDespesa}
          onNovo={() => {
            setTipoModal("despesa");
            setModalOpen(true);
          }}
        />

        <FinanceiroProximosVencimentos
          receitas={receitasFiltradas}
        />

        <FinanceiroInadimplencia
          receitas={receitasFiltradas}
        />

        <FinanceiroRelatorios
          receitas={receitasFiltradas}
          despesas={despesasFiltradas}
          nomeResidencia={nomeResidenciaSelecionada}
          dataDe={dataDe}
          dataAte={dataAte}
        />

      </div>
    )}

    {abaSelecionada === "receitas" && (
      <FinanceiroReceitas
        receitas={receitasListaVisivel}
        contas={contas}
        ordenacao={ordenacao}
        onOrdenar={setOrdenacao}
        onDelete={excluirReceita}
        onUpdate={atualizarReceita}
        onMarcarPago={marcarReceitaComoPaga}
        onEnviarCobranca={enviarCobranca}
        onEnviarSelecionadas={enviarCobrancasSelecionadas}
        enviandoLote={enviandoLote}
        onFixar={fixarReceita}
        onToggleRecorrente={toggleRecorrenteReceita}
        onArquivar={arquivarReceita}
        onEnviarSerasa={enviarSerasa}
        onRemoverSerasa={removerSerasa}
        onNovo={() => {
          setTipoModal("receita");
          setModalOpen(true);
        }}
      />
    )}

    {abaSelecionada === "historico" && (
      <FinanceiroReceitas
        receitas={receitasHistorico}
        contas={contas}
        ordenacao={ordenacao}
        onOrdenar={setOrdenacao}
        titulo="Histórico de Pagamentos"
        subtitulo="Receitas já pagas, enviadas pra cá pra não acumular na lista de Receitas."
        onDelete={excluirReceita}
        onUpdate={atualizarReceita}
        onMarcarPago={marcarReceitaComoPaga}
        onEnviarCobranca={enviarCobranca}
        onEnviarSelecionadas={enviarCobrancasSelecionadas}
        enviandoLote={enviandoLote}
        onFixar={fixarReceita}
        onToggleRecorrente={toggleRecorrenteReceita}
        onArquivar={arquivarReceita}
        onEnviarSerasa={enviarSerasa}
        onRemoverSerasa={removerSerasa}
        onNovo={() => {
          setTipoModal("receita");
          setModalOpen(true);
        }}
      />
    )}

    {abaSelecionada === "inadimplentes" && (
      <FinanceiroReceitas
        receitas={receitasInadimplentes}
        contas={contas}
        ordenacao={ordenacao}
        onOrdenar={setOrdenacao}
        titulo="Inadimplentes"
        subtitulo="Dívida de contratos já encerrados (Abandono, Inadimplência, Quebra de Contrato ou fim natural do contrato) -- classificada automaticamente ao encerrar, aguardando Marcar Pago ou Excluir."
        onDelete={excluirReceita}
        onUpdate={atualizarReceita}
        onMarcarPago={marcarReceitaComoPaga}
        onEnviarCobranca={enviarCobranca}
        onEnviarSelecionadas={enviarCobrancasSelecionadas}
        enviandoLote={enviandoLote}
        onFixar={fixarReceita}
        onToggleRecorrente={toggleRecorrenteReceita}
        onArquivar={arquivarReceita}
        onEnviarSerasa={enviarSerasa}
        onRemoverSerasa={removerSerasa}
        onNovo={() => {
          setTipoModal("receita");
          setModalOpen(true);
        }}
      />
    )}

    {abaSelecionada === "despesas" && (
      <FinanceiroDespesas
        despesas={despesasFiltradas}
        contas={contas}
        ordenacao={ordenacao}
        onOrdenar={setOrdenacao}
        onDelete={excluirDespesa}
        onUpdate={atualizarDespesa}
        onFixar={fixarDespesa}
        onNovo={() => {
          setTipoModal("despesa");
          setModalOpen(true);
        }}
      />
    )}

    {abaSelecionada === "fluxo-caixa" && (
      <FinanceiroFluxoCaixa
        receitas={receitasFiltradas}
        despesas={despesasFiltradas}
      />
    )}

    {abaSelecionada === "asaas" && (
      <FinanceiroAsaas />
    )}

    </FadeIn>

    <FinanceiroModal
      isOpen={modalOpen}
      onClose={() => setModalOpen(false)}
    >
      {tipoModal === "receita" ? (
        <ReceitaForm
          onSave={salvarReceita}
        />
      ) : (
        <DespesaForm
          onSave={salvarDespesa}
        />
      )}
    </FinanceiroModal>

      </PageContainer>

    </Page>
    
  </MainLayout>
)}