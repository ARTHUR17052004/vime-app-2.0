// Contratos do Arquivo (origem MANUAL) geralmente vêm de muito antes --
// o "Início" cadastrado pode ser de anos atrás, e o inquilino já
// renovou implicitamente várias vezes desde então (ciclos de 4 em 4
// meses, igual todo contrato novo do sistema). Calcular o fim batendo
// só "início + 4 meses" geraria uma data lá no passado, e o job de fim
// de contrato fecharia o contrato (e esvaziaria a kitnet!) na hora
// seguinte, mesmo o inquilino ainda morando lá. Em vez disso, acha em
// qual ciclo de 4 meses "hoje" cai e devolve o fim DESSE ciclo -- é daí
// que o contrato (e o job automático) retomam a vida normal: lembretes
// de vencimento, renovação, etc.
export function calcularFimCicloAtual(dataInicio, hoje = new Date()) {

  const inicio = new Date(dataInicio);

  if (Number.isNaN(inicio.getTime())) return null;

  let numeroCiclo = 1;
  let cicloInicio = new Date(inicio);

  while (true) {

    const proximoCicloInicio = new Date(cicloInicio);
    proximoCicloInicio.setMonth(proximoCicloInicio.getMonth() + 4);

    // "hoje" ainda está dentro do ciclo atual -- ele termina no MESMO
    // dia-do-mês do início, 4 meses depois (proximoCicloInicio), nunca
    // um dia antes. Bug relatado em 30/12/2026 (JAQUELINE: início dia
    // 14 dava fim dia 13 em vez de 14) -- "DIA + 4 MESES" tem que manter
    // o mesmo dia; só muda quando esse dia não existe no mês de destino
    // (ex.: 31/03 -> 30/06), e aí o próprio setMonth já resolve sozinho.
    if (proximoCicloInicio > hoje) {

      return { fimCiclo: proximoCicloInicio, numeroCiclo };

    }

    cicloInicio = proximoCicloInicio;
    numeroCiclo += 1;

  }

}
