"use client";

import { useEffect, useState } from "react";
import { UserX } from "lucide-react";

import Table from "../ui/Table";
import Badge from "../ui/Badge";
import Button from "../ui/Button";

import ReceitaSerasaModal from "../financeiro/ReceitaSerasaModal";

import { SerasaService } from "../../../services/serasa.service";
import { ReceitaService } from "../../../services/financeiro.service";
import { usePermissao } from "../../../hooks/usePermissao";

// Levantamento de quem já é inadimplência de verdade (classificada no
// Financeiro) mas ainda não foi enviado ao Serasa -- pedido do usuário
// em 10/12/2026, pra não precisar ir atrás um por um. Só mostra; a
// decisão de enviar continua manual, reaproveitando o mesmo modal/
// permissão/senha que o Financeiro já usa (financeiro.enviarSerasa).
export default function SerasaCandidatosCard() {

  const podeEnviarSerasa = usePermissao("financeiro.enviarSerasa");

  const [candidatos, setCandidatos] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [receitaSelecionada, setReceitaSelecionada] = useState(null);

  function carregar() {
    return SerasaService.candidatos()
      .then((resposta) => setCandidatos(resposta.data || []))
      .catch((err) => setErro(err.message || "Erro ao carregar os candidatos."))
      .finally(() => setCarregando(false));
  }

  useEffect(() => {

    carregar();

  }, []);

  async function confirmarEnvio(id, dados) {
    await ReceitaService.enviarSerasa(id, dados);
    await carregar();
  }

  return (

    <Table>

      <div className="px-6 pt-6">

        <div className="flex items-center gap-4">

          <div className="w-12 h-12 rounded-2xl bg-red-500/10 border border-red-500/20 flex items-center justify-center">
            <UserX className="w-6 h-6 text-red-400" />
          </div>

          <div>
            <h2 className="text-2xl font-bold text-[var(--text)]">Candidatos ao Serasa</h2>
            <p className="text-[var(--text-subtle)]">Já são inadimplência classificada no Financeiro e ainda não foram enviados.</p>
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

        ) : candidatos.length === 0 ? (

          <div className="text-center text-[var(--text-subtle)] py-10">
            Nenhum candidato agora -- toda inadimplência classificada já foi enviada ou removida.
          </div>

        ) : (

          <div className="space-y-4">

            {candidatos.map((item) => {

              const inquilino = item.inquilino || item.contrato?.inquilino;
              const unidade = item.contrato?.unidade || item.inquilino?.kitnet?.unidade;
              const kitnet = item.contrato?.kitnet || item.inquilino?.kitnet;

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

                    <Badge variant="red" size="sm">Inadimplente</Badge>

                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 mt-4">

                    <div>
                      <p className="text-xs text-[var(--text-faint)]">Valor da dívida</p>
                      <p className="text-sm font-semibold text-red-400">
                        R$ {Number(item.valor || 0).toFixed(2)}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-[var(--text-faint)]">Classificada em</p>
                      <p className="text-sm font-semibold text-[var(--text)]">
                        {item.classificadaInadimplenciaEm
                          ? new Date(item.classificadaInadimplenciaEm).toLocaleDateString("pt-BR")
                          : "-"}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-[var(--text-faint)]">Motivo</p>
                      <p className="text-sm font-semibold text-[var(--text)] truncate">
                        {item.classificacaoInadimplencia || "-"}
                      </p>
                    </div>

                  </div>

                  {podeEnviarSerasa && (
                    <div className="mt-4 flex justify-end">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setReceitaSelecionada(item)}
                      >
                        Enviar ao Serasa
                      </Button>
                    </div>
                  )}

                </div>

              );

            })}

          </div>

        )}

      </div>

      <ReceitaSerasaModal
        isOpen={!!receitaSelecionada}
        receita={receitaSelecionada}
        onClose={() => setReceitaSelecionada(null)}
        onConfirmar={confirmarEnvio}
      />

    </Table>

  );

}
