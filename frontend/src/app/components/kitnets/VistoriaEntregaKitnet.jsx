"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Clock, TriangleAlert } from "lucide-react";
import { MS_DIA } from "@/utils/prazoAlerta";

// Vazia há 5 dias (VacanciaKitnet) e "Vistoria de entrega" (atrasada
// há 6 dias) são DUAS coisas diferentes rastreadas em tabelas
// separadas (Kitnet.vazioDesde x Vistoria.dataProxima) -- pedido do
// usuário em 16/12/2026, depois de achar kitnets com os dois relógios
// visivelmente dessincronizados (bug de vistoria duplicada corrigido
// no mesmo dia, ver kitnetOcupacao.js): esse selo mostra o status da
// vistoria BEM do lado da vacância, pra quem olha a lista perceber na
// hora se o zelador já foi lá (Realizada), ainda não venceu o prazo
// (Aberta) ou já está atrasada -- com o MESMO número de dias que a
// tela de Vistorias mostra (AtrasoVistoria.jsx), pra nunca bater
// diferente entre as duas telas.
export default function VistoriaEntregaKitnet({ kitnet }) {

  const vistoria = kitnet.vistoriaEntrega;

  const dataProximaMs =
    vistoria && vistoria.status !== "REALIZADA" && vistoria.status !== "CANCELADA" && vistoria.dataProxima
      ? new Date(vistoria.dataProxima).getTime()
      : null;

  const [agora, setAgora] = useState(() => Date.now());

  const vencida = dataProximaMs !== null && agora >= dataProximaMs;

  useEffect(() => {

    if (dataProximaMs === null) return;

    // Só o texto muda de dia em dia depois de vencida -- um minuto já
    // garante pegar a virada sem ficar recalculando à toa.
    const intervalo = setInterval(() => setAgora(Date.now()), 60000);

    return () => clearInterval(intervalo);

  }, [dataProximaMs]);

  if (kitnet.status !== "DISPONIVEL" || !vistoria) return null;

  if (vistoria.status === "REALIZADA") {

    return (
      <span
        className="
          inline-flex items-center gap-1.5
          rounded-full
          bg-emerald-500/15 text-emerald-400
          px-3 py-1.5
          text-xs font-semibold
          whitespace-nowrap
        "
        title="O zelador já fez a vistoria de entrega dessa vacância"
      >
        <CheckCircle2 size={14} />
        Vistoria realizada
      </span>
    );

  }

  if (vistoria.status === "CANCELADA" || dataProximaMs === null) return null;

  if (!vencida) {

    return (
      <span
        className="
          inline-flex items-center gap-1.5
          rounded-full
          bg-amber-500/15 text-amber-400
          px-3 py-1.5
          text-xs font-semibold
          whitespace-nowrap
        "
        title="Vistoria de entrega ainda dentro do prazo (72h)"
      >
        <Clock size={14} />
        Vistoria em aberto
      </span>
    );

  }

  const dias = Math.floor((agora - dataProximaMs) / MS_DIA) + 1;

  return (
    <span
      className="
        inline-flex items-center gap-1.5
        rounded-full
        bg-red-500/15 text-red-400
        px-3 py-1.5
        text-xs font-semibold
        whitespace-nowrap
      "
      title="Vistoria de entrega atrasada"
    >
      <TriangleAlert size={14} />
      {`Vistoria em atraso há ${dias} ${dias === 1 ? "dia" : "dias"}`}
    </span>
  );

}
