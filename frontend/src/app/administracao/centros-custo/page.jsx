"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Landmark, Pencil, Plus, Trash2 } from "lucide-react";

import MainLayout from "../../components/layout/MainLayout";
import FadeIn from "../../components/ui/FadeIn";
import Page from "../../components/ui/Page";
import PageContainer from "../../components/ui/PageContainer";
import PageSection from "../../components/ui/PageSection";
import Card from "../../components/ui/Card";
import Button from "../../components/ui/Button";
import Badge from "../../components/ui/Badge";

import { CentroCustoService } from "@/services/centroCustos.service";

export default function CentrosCustoPage() {

  const router = useRouter();

  const [centrosCusto, setCentrosCusto] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);

  const [editandoId, setEditandoId] = useState(null);
  const [nome, setNome] = useState("");
  const [ativo, setAtivo] = useState(true);

  const carregar = useCallback(async () => {

    try {

      setCarregando(true);

      const resposta = await CentroCustoService.listar();

      setCentrosCusto(resposta.data || []);

    } catch (err) {

      console.error("Erro ao carregar centros de custo:", err);
      alert(err.message || "Erro ao carregar centros de custo.");

    } finally {

      setCarregando(false);

    }

  }, []);

  useEffect(() => {

    // eslint-disable-next-line react-hooks/set-state-in-effect
    carregar();

  }, [carregar]);

  function cancelarEdicao() {
    setEditandoId(null);
    setNome("");
    setAtivo(true);
  }

  function editar(centroCusto) {
    setEditandoId(centroCusto.id);
    setNome(centroCusto.nome);
    setAtivo(centroCusto.ativo);
  }

  async function salvar(e) {

    e.preventDefault();

    if (!nome.trim()) return;

    setSalvando(true);

    try {

      if (editandoId) {
        await CentroCustoService.atualizar(editandoId, { nome: nome.trim(), ativo });
      } else {
        await CentroCustoService.criar({ nome: nome.trim(), ativo });
      }

      cancelarEdicao();

      await carregar();

    } catch (err) {

      alert(err.message || "Erro ao salvar centro de custo.");

    } finally {

      setSalvando(false);

    }

  }

  async function excluir(centroCusto) {

    if (!confirm(`Excluir o centro de custo "${centroCusto.nome}"?`)) {
      return;
    }

    try {

      await CentroCustoService.remover(centroCusto.id);

      if (editandoId === centroCusto.id) cancelarEdicao();

      await carregar();

    } catch (err) {

      alert(err.message || "Erro ao excluir centro de custo.");

    }

  }

  return (

    <MainLayout>

      <Page>

        <PageContainer>

          <FadeIn>

            <div className="flex items-center justify-between flex-wrap gap-4">

              <div>

                <h1 className="text-5xl font-black text-[var(--text)]">
                  Centros de Custo
                </h1>

                <p className="text-[var(--text-subtle)]">
                  Classificação contábil usada em Despesas e Solicitações --
                  puramente ilustrativa, não integra com banco nenhum.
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

          <PageSection spacing="xxl">

            <div className="grid lg:grid-cols-3 gap-6">

              <div className="lg:col-span-2">

                <Card>

                  <div className="flex items-center gap-3 mb-5">
                    <Landmark size={18} className="text-emerald-400" />
                    <h2 className="text-lg font-bold text-[var(--text)]">
                      Cadastrados
                    </h2>
                  </div>

                  {carregando ? (

                    <p className="text-[var(--text-subtle)] text-center py-10">
                      Carregando...
                    </p>

                  ) : centrosCusto.length === 0 ? (

                    <p className="text-[var(--text-subtle)] text-center py-10">
                      Nenhum centro de custo cadastrado ainda.
                    </p>

                  ) : (

                    <div className="space-y-2">

                      {centrosCusto.map((c) => (

                        <div
                          key={c.id}
                          className="flex items-center justify-between rounded-xl border border-[var(--border-token)] bg-[var(--surface-2)] px-4 py-3"
                        >

                          <div className="flex items-center gap-3">

                            <span className="text-[var(--text)] font-medium">
                              {c.nome}
                            </span>

                            <Badge variant={c.ativo ? "emerald" : "gray"}>
                              {c.ativo ? "Ativo" : "Inativo"}
                            </Badge>

                          </div>

                          <div className="flex items-center gap-1">

                            <button
                              onClick={() => editar(c)}
                              className="text-[var(--text-subtle)] hover:text-emerald-400 p-2"
                              title="Editar"
                            >
                              <Pencil size={16} />
                            </button>

                            <button
                              onClick={() => excluir(c)}
                              className="text-red-400 hover:text-red-300 p-2"
                              title="Excluir"
                            >
                              <Trash2 size={16} />
                            </button>

                          </div>

                        </div>

                      ))}

                    </div>

                  )}

                </Card>

              </div>

              <div>

                <Card>

                  <h2 className="text-lg font-bold text-[var(--text)] mb-5">
                    {editandoId ? "Editar centro de custo" : "Adicionar centro de custo"}
                  </h2>

                  <form onSubmit={salvar} className="space-y-4">

                    <div>
                      <label className="text-sm text-[var(--text-subtle)] block mb-1">Nome</label>
                      <input
                        type="text"
                        value={nome}
                        onChange={(e) => setNome(e.target.value)}
                        placeholder="Ex.: Manutenção Predial"
                        required
                        className="w-full rounded-xl border border-[var(--border-token)] bg-[var(--surface-inset)] px-4 py-3 text-[var(--text)]"
                      />
                    </div>

                    <label className="flex items-center gap-2 text-sm text-[var(--text-subtle)]">
                      <input
                        type="checkbox"
                        checked={ativo}
                        onChange={(e) => setAtivo(e.target.checked)}
                      />
                      Ativo (disponível pra escolher em Despesas/Solicitações)
                    </label>

                    <div className="flex gap-3">

                      <Button type="submit" disabled={salvando} className="flex-1 flex items-center justify-center gap-2">
                        <Plus size={16} />
                        {salvando ? "Salvando..." : editandoId ? "Salvar Alterações" : "Adicionar"}
                      </Button>

                      {editandoId && (
                        <Button type="button" variant="secondary" onClick={cancelarEdicao}>
                          Cancelar
                        </Button>
                      )}

                    </div>

                  </form>

                </Card>

              </div>

            </div>

          </PageSection>

        </PageContainer>

      </Page>

    </MainLayout>

  );

}
