"use client";

import { useEffect, useState } from "react";
import { ShieldAlert } from "lucide-react";

import Input from "../ui/Input";
import Button from "../ui/Button";

import { SerasaService } from "../../../services/serasa.service";
import { usePermissao } from "../../../hooks/usePermissao";

// Mesma ideia de card de configuração que Clicksign/WhatsApp/Asaas já
// têm -- só que aqui ainda não existe contrato/API real com a Serasa
// (pedido do usuário em 03/12/2026): só guarda qual provedor/parceiro
// é usado hoje e o link do portal dele, pra já existir no mesmo lugar
// quando a integração de verdade existir.
export default function SerasaConfigCard({ dados, onAtualizar }) {

  const podeEditar = usePermissao("serasa.editar");

  const [form, setForm] = useState({
    serasaProvedor: "",
    serasaPortalUrl: "",
    serasaObservacoes: "",
  });

  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!dados) return;

    // eslint-disable-next-line react-hooks/set-state-in-effect
    setForm({
      serasaProvedor: dados.serasaProvedor || "",
      serasaPortalUrl: dados.serasaPortalUrl || "",
      serasaObservacoes: dados.serasaObservacoes || "",
    });
  }, [dados]);

  async function salvar() {

    try {

      setSalvando(true);

      await SerasaService.atualizarConfiguracao(form);

      await onAtualizar?.();

    } catch (error) {

      alert(error.message || "Erro ao salvar a configuração do Serasa.");

    } finally {

      setSalvando(false);

    }

  }

  return (

    <div className="rounded-3xl border border-[var(--border-token)] bg-[var(--surface)] p-8 shadow-xl">

      <div className="flex items-center gap-4 mb-6">

        <div className="w-12 h-12 rounded-2xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center">
          <ShieldAlert className="w-6 h-6 text-purple-400" />
        </div>

        <div>
          <h2 className="text-2xl font-bold text-[var(--text)]">Configuração do Serasa</h2>
          <p className="text-[var(--text-subtle)]">
            Ainda sem integração automática -- isso só guarda quem é o provedor usado e como acessar o portal dele.
          </p>
        </div>

      </div>

      <div className="grid md:grid-cols-2 gap-5">

        <Input
          label="Provedor / parceiro usado"
          value={form.serasaProvedor}
          onChange={(e) => setForm({ ...form, serasaProvedor: e.target.value })}
          placeholder="Ex.: Serasa Experian, Boa Vista SCPC, Assertiva..."
          disabled={!podeEditar}
        />

        <Input
          label="Link do portal (pra negativar manualmente)"
          value={form.serasaPortalUrl}
          onChange={(e) => setForm({ ...form, serasaPortalUrl: e.target.value })}
          placeholder="https://..."
          disabled={!podeEditar}
        />

      </div>

      <div className="mt-5">

        <label className="block text-sm font-semibold text-[var(--text-muted)] mb-2">
          Observações
        </label>

        <textarea
          rows={3}
          value={form.serasaObservacoes}
          onChange={(e) => setForm({ ...form, serasaObservacoes: e.target.value })}
          placeholder="Ex.: login de acesso, prazo mínimo de atraso exigido, instruções internas..."
          disabled={!podeEditar}
          className="w-full rounded-2xl border border-[var(--border-token)] bg-[var(--surface-2)] p-3 text-[var(--text)] resize-none disabled:opacity-50"
        />

      </div>

      {podeEditar && (
        <div className="mt-6 flex justify-end">
          <Button onClick={salvar} loading={salvando}>
            Salvar
          </Button>
        </div>
      )}

    </div>

  );

}
