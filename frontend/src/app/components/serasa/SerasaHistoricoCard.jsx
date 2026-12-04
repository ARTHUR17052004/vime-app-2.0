"use client";

import { useEffect, useState } from "react";
import { History } from "lucide-react";

import Table from "../ui/Table";
import Badge from "../ui/Badge";
import Button from "../ui/Button";

import { SerasaService } from "../../../services/serasa.service";
import { ReceitaService } from "../../../services/financeiro.service";
import { usePermissao } from "../../../hooks/usePermissao";

// Histórico de negativação -- data/hora do envio, valor da dívida e
// quanto o provedor cobrou pelo SERVIÇO de negativar, pedido do
// usuário em 03/12/2026. Mesmo layout em mobile e desktop (lista de
// cards, sem tabela separada) -- regra do usuário de nunca deixar o
// desktop diferente/mais "feio" que o mobile.
//
// Remover do Serasa direto por aqui (pedido do usuário em 04/12/2026)
// -- mesma ação/permissão do menu de 3 pontinhos da Receita
// (financeiro.enviarSerasa), sem senha: reverter a negativação desfaz
// o dano, mesma lógica de "ligar disjuntor" não pedir senha.
export default function SerasaHistoricoCard() {

  const podeEnviarSerasa = usePermissao("financeiro.enviarSerasa");

  const [historico, setHistorico] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [removendoId, setRemovendoId] = useState(null);

  function carregar() {
    return SerasaService.historico()
      .then((resposta) => setHistorico(resposta.data || []))
      .catch((err) => setErro(err.message || "Erro ao carregar o histórico."))
      .finally(() => setCarregando(false));
  }

  useEffect(() => {

    carregar();

  }, []);

  async function removerDoSerasa(id) {

    try {

      setRemovendoId(id);

      await ReceitaService.removerSerasa(id);

      await carregar();

    } catch (err) {

      alert(err.message || "Erro ao remover do Serasa.");

    } finally {

      setRemovendoId(null);

    }

  }

  return (

    <Table>

      <div className="px-6 pt-6">

        <div className="flex items-center gap-4">

          <div className="w-12 h-12 rounded-2xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center">
            <History className="w-6 h-6 text-purple-400" />
          </div>

          <div>
            <h2 className="text-2xl font-bold text-[var(--text)]">Histórico de Negativação</h2>
            <p className="text-[var(--text-subtle)]">Cobranças já enviadas ao Serasa, com data, hora e custo do serviço.</p>
          </div>

        </div>

      </div>

      <div className="p-6">

        {erro && (
          <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-400">
            {erro}
          </div>
        )}

        {carregando ? (

          <div className="text-center text-[var(--text-subtle)] py-10">Carregando...</div>

        ) : historico.length === 0 ? (

          <div className="text-center text-[var(--text-subtle)] py-10">
            Nenhuma cobrança enviada ao Serasa ainda.
          </div>

        ) : (

          <div className="space-y-4">

            {historico.map((item) => {

              const inquilino = item.inquilino || item.contrato?.inquilino;
              const unidade = item.contrato?.unidade || item.inquilino?.kitnet?.unidade;
              const kitnet = item.contrato?.kitnet || item.inquilino?.kitnet;
              const ativa = !item.removidaSerasaEm;

              return (

                <div
                  key={item.id}
                  className="rounded-2xl border border-[var(--border-token)] bg-[var(--surface-2)] p-5"
                >

                  <div className="flex flex-wrap items-start justify-between gap-3">

                    <div className="min-w-0">

                      <h3 className="text-lg font-semibold text-[var(--text)] truncate">
                        {item.descricao}
                      </h3>

                      <p className="text-[var(--text-subtle)] mt-1 truncate">
                        {(inquilino?.nome || item.pagadorNome) || "-"}
                        {unidade?.nome ? ` · ${unidade.nome}` : ""}
                        {kitnet?.nome || kitnet?.numero ? ` · ${kitnet?.nome || kitnet?.numero}` : ""}
                      </p>

                    </div>

                    <Badge variant={ativa ? "purple" : "gray"} size="sm">
                      {ativa ? "Negativado" : "Removido"}
                    </Badge>

                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-4">

                    <div>
                      <p className="text-xs text-[var(--text-faint)]">Enviado em</p>
                      <p className="text-sm font-semibold text-[var(--text)]">
                        {new Date(item.enviadaSerasaEm).toLocaleDateString("pt-BR")}
                        {" "}
                        {new Date(item.enviadaSerasaEm).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-[var(--text-faint)]">Valor da dívida</p>
                      <p className="text-sm font-semibold text-red-400">
                        R$ {Number(item.valor || 0).toFixed(2)}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-[var(--text-faint)]">Taxa do serviço</p>
                      <p className="text-sm font-semibold text-[var(--text)]">
                        R$ {Number(item.taxaServicoSerasa || 0).toFixed(2)}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-[var(--text-faint)]">Enviado por</p>
                      <p className="text-sm font-semibold text-[var(--text)] truncate">
                        {item.enviadaSerasaPor || "-"}
                      </p>
                    </div>

                  </div>

                  {item.motivoSerasa && (
                    <p className="text-sm text-[var(--text-subtle)] mt-3">
                      Motivo: {item.motivoSerasa}
                    </p>
                  )}

                  {!ativa && (
                    <p className="text-xs text-[var(--text-faint)] mt-2">
                      Removido em {new Date(item.removidaSerasaEm).toLocaleDateString("pt-BR")} por {item.removidaSerasaPor || "-"}.
                    </p>
                  )}

                  {ativa && podeEnviarSerasa && (
                    <div className="mt-4 flex justify-end">
                      <Button
                        variant="secondary"
                        size="sm"
                        loading={removendoId === item.id}
                        onClick={() => removerDoSerasa(item.id)}
                      >
                        Remover do Serasa
                      </Button>
                    </div>
                  )}

                </div>

              );

            })}

          </div>

        )}

      </div>

    </Table>

  );

}
