"use client";

import { Zap } from "lucide-react";

import Card from "../ui/Card";
import Input from "../ui/Input";
import Button from "../ui/Button";

export default function EnergiaCard({
  dados = {},
  onChange = () => {},
  onSalvar = () => {},
  salvando = false,
  podeEditar = true,
}) {
  return (
    <Card className="rounded-3xl border border-[var(--border-token)] bg-[var(--surface)] backdrop-blur-xl shadow-xl p-6">

      <div className="flex items-center gap-3 mb-6">
        <div className="w-12 h-12 rounded-2xl bg-emerald-600/20 flex items-center justify-center">
          <Zap size={26} className="text-emerald-400" />
        </div>

        <div>
          <h2 className="text-xl font-semibold text-[var(--text)]">
            Rede de Energia
          </h2>

          <p className="text-sm text-[var(--text-subtle)]">
            Preço cobrado por kWh que passar do limite de cada kitnet.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

        <Input
          label="Preço por kWh excedente (R$)"
          type="number"
          step="0.01"
          value={dados.precoKwhExcedente ?? ""}
          onChange={(e) => onChange("precoKwhExcedente", e.target.value)}
        />

      </div>

      <p className="mt-4 text-xs text-[var(--text-faint)]">
        Vale pro sistema todo -- não é por kitnet nem por residência. A cobrança (categoria &quot;Excedente&quot;) só é gerada automaticamente enquanto esse valor for maior que zero.
      </p>

      {podeEditar && (
        <div className="mt-6 flex justify-end">
          <Button onClick={onSalvar} loading={salvando}>
            Salvar
          </Button>
        </div>
      )}

    </Card>
  );
}
