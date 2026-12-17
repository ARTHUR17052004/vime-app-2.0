"use client";

import { useEffect, useState } from "react";

import Modal from "../ui/Modal";
import Select from "../ui/Select";
import Button from "../ui/Button";

import { SolicitacaoService } from "@/services/solicitacao.service";

export default function SolicitacaoConfigAprovadorModal({ isOpen, onClose }) {

  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [candidatos, setCandidatos] = useState([]);
  const [usuarioId, setUsuarioId] = useState("");

  useEffect(() => {
    if (!isOpen) return;

    async function carregar() {
      try {
        setCarregando(true);

        const resposta = await SolicitacaoService.obterConfigAprovador();
        const dados = resposta.data || resposta;

        setCandidatos(dados.candidatos || []);
        setUsuarioId(dados.aprovadorId || "");
      } catch (err) {
        alert(err.message || "Erro ao carregar configuração.");
      } finally {
        setCarregando(false);
      }
    }

    carregar();
  }, [isOpen]);

  async function salvar() {
    try {
      setSalvando(true);

      await SolicitacaoService.definirAprovador(usuarioId || null);

      onClose?.();
    } catch (err) {
      alert(err.message || "Erro ao salvar configuração.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Modal
      open={isOpen}
      onClose={onClose}
      title="Aprovação por WhatsApp"
      subtitle='Quem recebe "Responda SIM ou NÃO" de cada nova solicitação.'
      size="sm"
    >

      {carregando ? (
        <p className="text-[var(--text-subtle)]">Carregando...</p>
      ) : (
        <div className="space-y-6">

          <Select
            label="Aprovador"
            value={usuarioId}
            onChange={(e) => setUsuarioId(e.target.value)}
            helperText="Só aparecem usuários ativos com telefone cadastrado."
          >
            <option value="">Nenhum (usa o padrão do sistema)</option>

            {candidatos.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome} -- {c.telefone}
              </option>
            ))}
          </Select>

          <div className="flex justify-end gap-3">

            <Button variant="ghost" onClick={onClose}>
              Cancelar
            </Button>

            <Button onClick={salvar} disabled={salvando}>
              {salvando ? "Salvando..." : "Salvar"}
            </Button>

          </div>

        </div>
      )}

    </Modal>
  );
}
