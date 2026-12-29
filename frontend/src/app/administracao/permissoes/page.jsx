/* eslint-disable react-hooks/set-state-in-effect */

"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, KeyRound, Lock } from "lucide-react";

import MainLayout from "../../components/layout/MainLayout";
import FadeIn from "../../components/ui/FadeIn";
import Page from "../../components/ui/Page";
import PageContainer from "../../components/ui/PageContainer";
import PageSection from "../../components/ui/PageSection";
import Card from "../../components/ui/Card";
import Select from "../../components/ui/Select";
import Button from "../../components/ui/Button";

import { PerfilService } from "@/services/perfis.service";

const CATALOGO = [
  {
    modulo: "Usuários",
    chave: "usuarios",
    acoes: ["visualizar", "criar", "editar", "excluir"],
    sempreAdministrador: true,
  },
  {
    modulo: "Perfis",
    chave: "perfis",
    acoes: ["visualizar", "criar", "editar", "excluir"],
    sempreAdministrador: true,
  },
  {
    modulo: "Permissões",
    chave: "permissoes",
    acoes: ["visualizar", "editar"],
    sempreAdministrador: true,
  },
  {
    modulo: "Dashboard",
    chave: "dashboard",
    // "visualizar" é o botão-mestre: sem ele, o perfil nem abre a tela
    // inicial. Os outros controlam cada pedaço dela, independente dos
    // outros módulos (ex.: pode ver a tela mas não o gráfico financeiro).
    acoes: ["visualizar", "indicadores", "financeiro", "ocupacao", "atividades", "alertas", "acoesRapidas", "statusSistema"],
  },
  {
    // Resumo inteligente de todo o sistema (ver /insights) -- só mostra
    // o que o perfil já pode ver nas telas de origem, nunca mais que isso.
    modulo: "VIME Insights",
    chave: "insights",
    acoes: ["visualizar"],
  },
  {
    // SABADO é a IA que explica os números do Insights -- permissão
    // separada da de "insights.visualizar" porque cada chamada tem custo
    // (API de IA), então dá pra controlar quem pode acionar isso.
    modulo: "SABADO (IA)",
    chave: "sabado",
    acoes: ["usar"],
  },
  {
    // Assistente Vime -- diferente do SABADO (só explica número já
    // calculado), este tem acesso de verdade ao código-fonte e ao banco
    // (ver assistenteFerramentasService.js no backend). Permissão
    // própria porque expõe mais informação (inclusive dado sensível de
    // inquilino) do que qualquer outra tela. Pedido do usuário em
    // 14/12/2026.
    modulo: "Assistente Vime",
    chave: "assistenteVime",
    acoes: ["usar"],
  },
  {
    modulo: "Locadores",
    chave: "locadores",
    acoes: ["visualizar", "criar", "editar", "excluir"],
  },
  {
    modulo: "Residências",
    chave: "unidades",
    acoes: ["visualizar", "criar", "editar", "excluir"],
  },
  {
    modulo: "Kitnets",
    chave: "kitnets",
    acoes: ["visualizar", "criar", "editar", "excluir", "reajusteEmMassa"],
  },
  {
    // Rede de Energia -- disjuntor WiFi (Tuya) de cada kitnet,
    // consumo x limite e corte. "controlar" cobre ligar/desligar;
    // desligar ainda pede senha por cima (ver
    // exigirConfirmacaoDesligarDisjuntor no backend), igual toda ação
    // sensível do sistema. "gerenciar" é a fila de disjuntores já
    // linkados na Tuya mas ainda sem kitnet (pedido do usuário em
    // 29/12/2026, ver DisjuntorPendente). Chave continua "disjuntores"
    // por baixo (não quebra permissão já concedida) -- só o nome mudou.
    modulo: "Rede de Energia",
    chave: "disjuntores",
    acoes: ["visualizar", "controlar", "gerenciar"],
  },
  {
    // Fechadura digital (Tuya) de cada kitnet -- pedido do usuário em
    // 08/12/2026, mesma ideia do disjuntor. "controlar" cobre
    // trancar/destrancar; destrancar ainda pede senha por cima (ver
    // exigirConfirmacaoDestrancarFechadura no backend), igual toda
    // ação sensível do sistema.
    modulo: "Fechaduras",
    chave: "fechaduras",
    acoes: ["visualizar", "controlar"],
  },
  {
    // Página de configuração + histórico de negativação (pedido do
    // usuário em 03/12/2026) -- "editar" é só a configuração (provedor/
    // portal/observações, trocada via apenasIrrestrito no backend);
    // enviar/remover a negativação em si continua em
    // "financeiro.enviarSerasa", nos 3 pontinhos de cada cobrança.
    modulo: "Serasa",
    chave: "serasa",
    acoes: ["visualizar", "editar"],
  },
  {
    // Calendário de gerência/operação -- eventos automáticos (contrato
    // vencendo, cobrança a vencer, vistoria agendada) + anotação livre
    // por dia. "editar" cobre criar/editar/excluir anotação; os
    // eventos automáticos nunca são editáveis (vêm de outro módulo).
    modulo: "Agenda",
    chave: "agenda",
    acoes: ["visualizar", "editar"],
  },
  {
    // Quadro Kanban (reconstrução do BY) -- livre estilo Trello,
    // qualquer um com "editar" cria lista/cartão/etiqueta/checklist.
    modulo: "Kanban",
    chave: "kanban",
    acoes: ["visualizar", "editar"],
  },
  {
    modulo: "Inquilinos",
    chave: "inquilinos",
    acoes: ["visualizar", "criar", "editar", "excluir"],
  },
  {
    modulo: "Contratos",
    chave: "contratos",
    acoes: ["visualizar", "criar", "editar", "excluir"],
  },
  {
    // Contrato que já existia em papel e só foi cadastrado aqui pra ficar
    // organizado (sem assinatura digital) -- separado de "Contratos" de
    // propósito, pra dar pra liberar um sem liberar o outro.
    modulo: "Arquivo de Contratos",
    chave: "arquivoContratos",
    acoes: ["visualizar", "criar", "editar", "excluir"],
  },
  {
    modulo: "Financeiro",
    chave: "financeiro",
    // "editarValor" e as 4 "excluir*" são à parte de "editar" de
    // propósito -- editar uma cobrança já lançada (qualquer campo) ou
    // excluir ela de vez são sensíveis (ver
    // middlewares/permissaoMiddleware.js: as duas exigem também motivo
    // + a senha de quem está fazendo, e disparam notificação pra
    // equipe inteira). A exclusão foi separada por status da receita
    // (pedido do usuário em 02/12/2026) -- excluir uma receita Paga é
    // bem mais grave que excluir uma Pendente que nem foi pro banco
    // ainda, então cada uma tem sua própria permissão. "excluir" (sem
    // sufixo) continua existindo só como fallback pra Cancelada.
    acoes: [
      "visualizar",
      "editar",
      "editarValor",
      "excluir",
      "excluirPaga",
      "excluirAberto",
      "excluirAtrasada",
      "excluirPendenteNaoEnviada",
      "exportar",
      "marcarPago",
      "enviarSerasa",
    ],
  },
  {
    modulo: "Solicitações",
    chave: "solicitacoes",
    acoes: ["visualizar", "criar", "editar", "excluir", "classificar", "aprovar", "configurar"],
  },
  {
    modulo: "Vistorias",
    chave: "vistorias",
    acoes: ["visualizar", "criar", "editar", "excluir", "exportar"],
  },
  {
    modulo: "Relatórios",
    chave: "relatorios",
    // "enviar"/"cancelarEnvio" são da área de envio agendado por e-mail
    // (ver RelatorioEnvio.jsx) -- à parte de "exportar" (baixar na hora)
    // de propósito, pra dar pra liberar um sem liberar o outro.
    // "naoConformidades" é o painel de não conformidades operacionais
    // (RelatorioNaoConformidades.jsx), pedido do usuário em 28/12/2026.
    acoes: ["visualizar", "exportar", "enviar", "cancelarEnvio", "naoConformidades"],
  },
  {
    modulo: "Suporte Técnico",
    chave: "suporte",
    acoes: ["visualizar", "criar", "editar", "excluir"],
  },
  {
    // Feedback do inquilino via QR Code fixo na kitnet (sem login) --
    // pedido do usuário em 10/12/2026.
    modulo: "Feedbacks",
    chave: "feedbacks",
    acoes: ["visualizar", "triagem", "excluir", "qrcode"],
  },
  {
    modulo: "Configurações",
    chave: "configuracoes",
    acoes: ["visualizar", "editar"],
  },
  {
    modulo: "Auditoria",
    chave: "auditoria",
    acoes: ["visualizar"],
  },
  {
    modulo: "Logs",
    chave: "logs",
    acoes: ["visualizar"],
  },
  {
    modulo: "Asaas — Configuração",
    chave: "asaasConfig",
    acoes: ["visualizar", "editar", "testarConexao"],
  },
  {
    modulo: "Asaas — Transações",
    chave: "asaasTransacoes",
    acoes: ["visualizar", "criar", "editar", "enviar", "exportar"],
  },
  {
    modulo: "Clicksign",
    chave: "clicksign",
    acoes: ["visualizar", "testarConexao", "enviar", "cancelar", "signatariosFixos", "sincronizar"],
  },
  {
    modulo: "WhatsApp",
    chave: "whatsapp",
    acoes: ["visualizar", "enviar", "conectar", "configurar", "assistenteConfigurar", "relatorio"],
  },
  {
    modulo: "Notificações",
    chave: "notificacoes",
    acoes: ["visualizar", "gerenciar"],
  },
  {
    // Feriados nacionais/estaduais pros relógios de 72h (vencimento,
    // atraso, corte de água/energia, esvaziar kitnet) -- não é por
    // locador, vale pro sistema inteiro (pedido do usuário em 23/11/2026).
    modulo: "Feriados",
    chave: "feriados",
    acoes: ["visualizar", "editar"],
  },
  {
    // Classificação contábil usada em Despesas e Solicitações -- não é
    // por locador, vale pro sistema inteiro (pedido do usuário em
    // 18/12/2026).
    modulo: "Centros de Custo",
    chave: "centrosCusto",
    acoes: ["visualizar", "editar"],
  },
];

const ROTULOS_ACAO = {
  visualizar: "Visualizar",
  criar: "Criar",
  editar: "Editar",
  excluir: "Excluir",
  reajusteEmMassa: "Reajuste em massa do aluguel (várias kitnets de uma vez, exige senha)",
  excluirPaga: "Excluir cobrança Paga (exige senha + motivo)",
  excluirAberto: "Excluir cobrança Em Aberto -- já enviada ao banco (exige senha + motivo)",
  excluirAtrasada: "Excluir cobrança Atrasada (exige senha + motivo)",
  excluirPendenteNaoEnviada: "Excluir cobrança Pendente ainda não enviada ao banco (exige senha + motivo)",
  exportar: "Exportar",
  marcarPago: "Marcar receita/despesa como paga",
  enviarSerasa: "Enviar/remover cobrança do Serasa -- negativar o inquilino (envio exige senha + motivo)",
  editarValor: "Editar cobrança (exige senha + motivo)",
  classificar: "Classificar solicitações",
  triagem: "Marcar feedback como lido/resolvido",
  qrcode: "Gerar/baixar QR Code da kitnet",
  testarConexao: "Testar conexão",
  enviar: "Enviar",
  cancelar: "Cancelar",
  cancelarEnvio: "Cancelar envio agendado",
  signatariosFixos: "Signatários fixos",
  sincronizar: "Sincronizar",
  conectar: "Conectar / QR Code",
  configurar: "Configurar",
  assistenteConfigurar: "Configurar assistente de IA",
  relatorio: "Relatório de mensagens enviadas",
  gerenciar: "Gerenciar",
  indicadores: "Indicadores (Residências, Kitnets, Inquilinos, Vazias, Solicitações)",
  financeiro: "Financeiro (receitas mensais, recebido/pendente/atrasado)",
  ocupacao: "Ocupação (gráfico de ocupadas x vazias)",
  atividades: "Atividades / solicitações recentes",
  alertas: "Alertas",
  acoesRapidas: "Ações rápidas",
  statusSistema: "Status do sistema",
};

export default function PermissoesPage() {

  const router = useRouter();

  const [perfis, setPerfis] = useState([]);
  const [loading, setLoading] = useState(true);
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [perfilId, setPerfilId] = useState("");
  const [selecionadas, setSelecionadas] = useState(new Set());

  const carregarPerfis = useCallback(async () => {

    try {

      setLoading(true);

      const resposta = await PerfilService.listar();

      const lista = Array.isArray(resposta)
        ? resposta
        : resposta.data || [];

      setPerfis(lista);

      if (lista.length > 0) {
        setPerfilId((atual) => atual || lista[0].id);
      }

    } catch (err) {

      console.error(err);

      setErro(
        err.message ||
        "Erro ao carregar perfis."
      );

    } finally {

      setLoading(false);

    }

  }, []);

  useEffect(() => {

    carregarPerfis();

  }, [carregarPerfis]);

  useEffect(() => {

    const perfil = perfis.find((p) => p.id === perfilId);

    setSelecionadas(
      new Set(perfil?.permissoes || [])
    );

  }, [perfilId, perfis]);

  const perfilAtual = useMemo(
    () => perfis.find((p) => p.id === perfilId),
    [perfis, perfilId]
  );

  function alternar(chavePermissao) {

    setSelecionadas((atual) => {

      const nova = new Set(atual);

      if (nova.has(chavePermissao)) {
        nova.delete(chavePermissao);
      } else {
        nova.add(chavePermissao);
      }

      return nova;

    });

  }

  function alternarModuloCompleto(modulo) {

    const chaves = modulo.acoes.map(
      (acao) => `${modulo.chave}.${acao}`
    );

    const todasMarcadas = chaves.every(
      (chave) => selecionadas.has(chave)
    );

    setSelecionadas((atual) => {

      const nova = new Set(atual);

      chaves.forEach((chave) => {
        if (todasMarcadas) {
          nova.delete(chave);
        } else {
          nova.add(chave);
        }
      });

      return nova;

    });

  }

  async function salvar() {

    if (!perfilId) return;

    setSalvando(true);

    try {

      await PerfilService.atualizar(perfilId, {
        permissoes: Array.from(selecionadas),
      });

      await carregarPerfis();

      alert("Permissões salvas com sucesso.");

    } catch (err) {

      alert(
        err.message ||
        "Erro ao salvar permissões."
      );

    } finally {

      setSalvando(false);

    }

  }

  return (

    <MainLayout>

      <Page>

        <PageContainer>

          <FadeIn>

            <div className="flex items-center justify-between">

              <div>

                <h1 className="text-5xl font-black text-[var(--text)]">
                  Permissões
                </h1>

                <p className="text-[var(--text-subtle)]">
                  Controle de acesso por perfil
                </p>

              </div>

              <button
                onClick={() => router.back()}
                className="
                  px-5
                  py-3
                  rounded-xl
                  bg-[var(--surface-3)]
                  hover:bg-[var(--surface-3)]
                  text-[var(--text)]
                  flex
                  items-center
                  gap-2
                "
              >
                <ArrowLeft size={18} />
                Voltar
              </button>

            </div>

          </FadeIn>

          {erro && (

            <div
              className="
                mb-6
                rounded-2xl
                border
                border-red-500/20
                bg-red-500/10
                px-5
                py-4
                text-red-300
              "
            >
              {erro}
            </div>

          )}

          <PageSection spacing="lg">

            <Select
              label="Perfil"
              value={perfilId}
              onChange={(e) => setPerfilId(e.target.value)}
              options={perfis.map((perfil) => ({
                label: perfil.nome,
                value: perfil.id,
              }))}
            />

          </PageSection>

          {loading ? (

            <Card>
              <p className="text-[var(--text-subtle)] text-center py-10">
                Carregando...
              </p>
            </Card>

          ) : !perfilAtual ? (

            <Card>
              <p className="text-[var(--text-subtle)] text-center py-10">
                Nenhum perfil cadastrado ainda.
              </p>
            </Card>

          ) : (

            <PageSection spacing="xxl">

              <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-6">

                {CATALOGO.map((modulo) => (

                  <Card key={modulo.chave}>

                    <div
                      className="
                        flex
                        items-center
                        justify-between
                        mb-5
                      "
                    >

                      <div className="flex items-center gap-3">

                        <KeyRound
                          size={18}
                          className="text-emerald-400"
                        />

                        <h3 className="text-lg font-bold text-[var(--text)]">
                          {modulo.modulo}
                        </h3>

                      </div>

                      <button
                        type="button"
                        onClick={() => alternarModuloCompleto(modulo)}
                        className="
                          text-xs
                          font-semibold
                          text-emerald-400
                          hover:text-emerald-300
                        "
                      >
                        Marcar tudo
                      </button>

                    </div>

                    {modulo.sempreAdministrador && (

                      <div
                        className="
                          mb-4
                          flex
                          items-start
                          gap-2
                          rounded-xl
                          border
                          border-yellow-500/20
                          bg-yellow-500/10
                          px-4
                          py-3
                          text-xs
                          text-yellow-300
                        "
                      >
                        <Lock size={14} className="mt-0.5 shrink-0" />
                        <span>
                          Por segurança, só o perfil ADMINISTRADOR mexe aqui, mesmo que
                          você marque estas caixinhas para outro perfil -- gerenciar
                          usuários, perfis e permissões fica travado pra evitar que
                          alguém dê acesso a si mesmo.
                        </span>
                      </div>

                    )}

                    <div className="space-y-3">

                      {modulo.acoes.map((acao) => {

                        const chave = `${modulo.chave}.${acao}`;

                        return (

                          <label
                            key={chave}
                            className="
                              flex
                              items-center
                              gap-3
                              text-[var(--text-muted)]
                              cursor-pointer
                            "
                          >

                            <input
                              type="checkbox"
                              checked={selecionadas.has(chave)}
                              onChange={() => alternar(chave)}
                            />

                            {ROTULOS_ACAO[acao] || acao}

                          </label>

                        );

                      })}

                    </div>

                  </Card>

                ))}

              </div>

              <div className="mt-8 flex justify-end">

                <Button onClick={salvar} disabled={salvando}>
                  {salvando ? "Salvando..." : "Salvar Permissões"}
                </Button>

              </div>

            </PageSection>

          )}

        </PageContainer>

      </Page>

    </MainLayout>

  );

}
