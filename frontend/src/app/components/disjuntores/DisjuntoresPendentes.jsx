/* eslint-disable react-hooks/set-state-in-effect */

"use client";

import { useEffect, useState } from "react";
import { Plus, Wrench, X } from "lucide-react";

import Button from "../ui/Button";
import Input from "../ui/Input";
import SelectBusca from "../common/SelectBusca";

import { DisjuntorService } from "@/services/disjuntores.service";
import { KitnetService } from "@/services/kitnets.service";

// Disjuntores Tuya já linkados na nuvem (Tuya IoT Platform > Devices)
// mas ainda sem kitnet -- pedido do usuário em 29/12/2026: várias
// unidades compradas e linkadas de uma vez, instaladas uma por vez em
// dias diferentes. "Instalar" aqui só grava o Device ID na kitnet
// escolhida (mesmo campo de sempre, ver KitnetForm.jsx) e tira da fila.
export default function DisjuntoresPendentes({ kitnets, podeGerenciar, onInstalado }) {

  const [pendentes, setPendentes] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");

  const [novoDeviceId, setNovoDeviceId] = useState("");
  const [novoApelido, setNovoApelido] = useState("");
  const [cadastrando, setCadastrando] = useState(false);
  const [formAberto, setFormAberto] = useState(false);

  const [kitnetEscolhida, setKitnetEscolhida] = useState({});
  const [instalandoId, setInstalandoId] = useState(null);
  const [removendoId, setRemovendoId] = useState(null);

  async function carregarPendentes() {
    try {
      const resposta = await DisjuntorService.listarPendentes();
      setPendentes(resposta.data || []);
    } catch (err) {
      setErro(err.message || "Erro ao carregar a fila de disjuntores.");
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregarPendentes();
  }, []);

  if (!podeGerenciar) return null;

  const kitnetsDisponiveis = (kitnets || [])
    .filter((k) => !k.disjuntorDeviceId)
    .map((k) => ({ id: k.id, label: `${k.unidadeNome} -- ${k.numero}` }));

  async function cadastrar(e) {

    e.preventDefault();
    setErro("");

    if (!novoDeviceId.trim() || !novoApelido.trim()) {
      setErro("Informe o Device ID e um apelido.");
      return;
    }

    setCadastrando(true);

    try {
      await DisjuntorService.cadastrarPendente({ deviceId: novoDeviceId.trim(), apelido: novoApelido.trim() });
      setNovoDeviceId("");
      setNovoApelido("");
      setFormAberto(false);
      await carregarPendentes();
    } catch (err) {
      setErro(err.message || "Erro ao cadastrar o disjuntor.");
    } finally {
      setCadastrando(false);
    }

  }

  async function instalar(pendente) {

    const kitnetId = kitnetEscolhida[pendente.id];
    if (!kitnetId) {
      setErro("Escolha a kitnet antes de instalar.");
      return;
    }

    setErro("");
    setInstalandoId(pendente.id);

    try {
      await KitnetService.atualizar(kitnetId, { disjuntorDeviceId: pendente.deviceId });
      await DisjuntorService.removerPendente(pendente.id, "instalado");
      await carregarPendentes();
      onInstalado?.();
    } catch (err) {
      setErro(err.message || "Erro ao instalar o disjuntor nessa kitnet.");
    } finally {
      setInstalandoId(null);
    }

  }

  async function remover(pendente) {

    setErro("");
    setRemovendoId(pendente.id);

    try {
      await DisjuntorService.removerPendente(pendente.id);
      await carregarPendentes();
    } catch (err) {
      setErro(err.message || "Erro ao remover da fila.");
    } finally {
      setRemovendoId(null);
    }

  }

  if (carregando) return null;
  if (pendentes.length === 0 && !formAberto) {
    return (
      <div className="flex justify-end mb-6 -mt-4">
        <button
          onClick={() => setFormAberto(true)}
          className="text-xs font-medium text-[var(--text-faint)] hover:text-[var(--text)] inline-flex items-center gap-1.5 transition"
        >
          <Plus size={13} />
          Cadastrar disjuntor aguardando instalação
        </button>
      </div>
    );
  }

  return (

    <div className="rounded-2xl border border-[var(--border-token)] bg-[var(--surface)] backdrop-blur-[24px] p-6 mb-6">

      <div className="flex items-center justify-between gap-3 flex-wrap mb-1">
        <div className="flex items-center gap-2">
          <Wrench size={16} className="text-amber-400" />
          <h2 className="text-lg font-bold text-[var(--text)]">Disjuntores aguardando instalação</h2>
        </div>

        {!formAberto && (
          <button
            onClick={() => setFormAberto(true)}
            className="text-xs font-medium text-[var(--text-faint)] hover:text-[var(--text)] inline-flex items-center gap-1.5 transition"
          >
            <Plus size={13} />
            Cadastrar outro
          </button>
        )}
      </div>

      <p className="text-[var(--text-subtle)] text-sm mt-1 mb-4">
        Já linkados na Tuya, só falta instalar fisicamente e escolher a kitnet.
      </p>

      {formAberto && (
        <form onSubmit={cadastrar} className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end mb-5 pb-5 border-b border-[var(--border-token)]">

          <div className="sm:col-span-2">
            <Input
              label="Device ID da Tuya"
              value={novoDeviceId}
              onChange={(e) => setNovoDeviceId(e.target.value)}
              placeholder="Ex.: eb6bbd439401b4be2858ht"
            />
          </div>

          <div className="sm:col-span-2">
            <Input
              label="Apelido"
              value={novoApelido}
              onChange={(e) => setNovoApelido(e.target.value)}
              placeholder="Ex.: disjuntor 6"
            />
          </div>

          <div className="flex items-center gap-2">
            <Button type="submit" size="sm" disabled={cadastrando} loading={cadastrando}>
              Adicionar
            </Button>
            <button
              type="button"
              onClick={() => { setFormAberto(false); setNovoDeviceId(""); setNovoApelido(""); }}
              className="text-[var(--text-faint)] hover:text-[var(--text)] shrink-0"
            >
              <X size={18} />
            </button>
          </div>

        </form>
      )}

      {erro && <p className="text-sm text-red-400 mb-4">{erro}</p>}

      {pendentes.length > 0 && (
        <div className="space-y-3">
          {pendentes.map((p) => (

            <div key={p.id} className="rounded-xl border border-[var(--border-token)] p-4 flex flex-col sm:flex-row sm:items-end gap-3">

              <div className="sm:w-48 shrink-0">
                <p className="font-semibold text-[var(--text)]">{p.apelido}</p>
                <p className="text-xs text-[var(--text-faint)] font-mono truncate">{p.deviceId}</p>
              </div>

              <div className="flex-1 min-w-0">
                <SelectBusca
                  value={kitnetEscolhida[p.id] || ""}
                  onChange={(id) => setKitnetEscolhida((prev) => ({ ...prev, [p.id]: id }))}
                  options={kitnetsDisponiveis}
                  placeholder="Escolha a kitnet..."
                />
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Button
                  size="sm"
                  disabled={!kitnetEscolhida[p.id] || instalandoId === p.id}
                  loading={instalandoId === p.id}
                  onClick={() => instalar(p)}
                >
                  Instalar
                </Button>
                <button
                  onClick={() => remover(p)}
                  disabled={removendoId === p.id}
                  className="text-xs text-red-400 hover:text-red-300 font-medium disabled:opacity-50 px-2"
                >
                  Remover
                </button>
              </div>

            </div>

          ))}
        </div>
      )}

    </div>

  );

}
