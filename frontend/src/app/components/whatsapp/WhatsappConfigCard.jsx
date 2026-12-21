"use client";

import { useEffect, useState } from "react";

import Input from "../ui/Input";
import Select from "../ui/Select";
import Button from "../ui/Button";

import { WhatsappService } from "../../../services/whatsapp.service";
import { usePermissao } from "../../../hooks/usePermissao";

export default function WhatsappConfigCard({
  dados,
  onAtualizar,
}) {
  const podeConfigurar = usePermissao("whatsapp.configurar");

  const [form, setForm] = useState({
    nomeConexao: "",
    numero: "",
    provider: "META",
    webhook: "",
    token: "",
    phoneNumberId: "",
  });

  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    if (!dados) return;

    setForm({
      nomeConexao: dados.nomeConexao || "",
      numero: dados.numero || "",
      provider: dados.provider || "META",
      webhook: dados.webhook || "",
      token: dados.token || "",
      phoneNumberId: dados.phoneNumberId || "",
    });
  }, [dados]);

  async function salvar() {
    try {
      setSalvando(true);

      await WhatsappService.salvarConfiguracao(form);

      alert("Configuração salva com sucesso!");

      onAtualizar?.();
    } catch (error) {
      console.error(error);

      alert(`Erro ao salvar configuração: ${error.response?.data?.message || error.message}`);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div
      className="
        rounded-3xl
        border
        border-[var(--border-token)]
        bg-[#101827]
        p-8
        shadow-xl
      "
    >
      <h2 className="mb-6 text-2xl font-bold text-[var(--text)]">
        Configuração da Conexão
      </h2>

      <div className="grid md:grid-cols-2 gap-5">

        <Input
          label="Nome da Conexão"
          value={form.nomeConexao}
          onChange={(e) =>
            setForm({
              ...form,
              nomeConexao: e.target.value,
            })
          }
        />

        <Input
          label="Número"
          value={form.numero}
          onChange={(e) =>
            setForm({
              ...form,
              numero: e.target.value,
            })
          }
        />

        <Select
          label="Provider"
          value={form.provider}
          onChange={(e) =>
            setForm({
              ...form,
              provider: e.target.value,
            })
          }
          options={[
            {
              label: "Meta Cloud API",
              value: "META",
            },
            {
              label: "UltraMsg",
              value: "ULTRAMSG",
            },
          ]}
        />

        <Input
          label="Webhook"
          value={form.webhook}
          onChange={(e) =>
            setForm({
              ...form,
              webhook: e.target.value,
            })
          }
        />

        <Input
          label="Phone Number ID (Meta)"
          value={form.phoneNumberId}
          onChange={(e) =>
            setForm({
              ...form,
              phoneNumberId: e.target.value,
            })
          }
          placeholder="Ex: 123456789012345"
        />

        <Input
          label="Access Token (Meta)"
          type="password"
          value={form.token}
          onChange={(e) =>
            setForm({
              ...form,
              token: e.target.value,
            })
          }
          placeholder="EAAG..."
        />

      </div>

      <p className="mt-4 text-sm text-[var(--text-faint)]">
        O Phone Number ID e o Access Token são obtidos no painel do{" "}
        <strong>Meta for Developers</strong>, dentro do seu app do WhatsApp Business API.
      </p>

      <p className="mt-2 text-sm text-yellow-500">
        Atenção: um token temporário do Meta expira em 24 horas. Para uma conexão
        permanente, gere um token de <strong>Usuário do Sistema</strong> (System User)
        sem expiração no Meta Business Suite.
      </p>

      <div className="mt-8 flex gap-4 flex-wrap">

        {podeConfigurar && (
          <Button
            onClick={salvar}
            disabled={salvando}
          >
            {salvando
              ? "Salvando..."
              : "Salvar Configuração"}
          </Button>
        )}

        <Button
          variant="secondary"
          onClick={onAtualizar}
        >
          Atualizar Status
        </Button>

      </div>

    </div>
  );
}