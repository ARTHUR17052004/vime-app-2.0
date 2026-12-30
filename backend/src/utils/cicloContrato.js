// Mesma lógica de frontend/src/utils/cicloContrato.js (só que usada
// aqui pra renovação de verdade, não só pra exibição/cálculo de
// contrato importado do Arquivo): todo contrato (novo ou antigo) vive
// em ciclos fixos de 4 em 4 meses, contados a partir do dataInicio
// ORIGINAL -- nunca a partir de "hoje" (quando o job/clique de renovar
// aconteceu). Acha em qual ciclo "hoje" cai e devolve o fim DESSE
// ciclo, sempre no mesmo dia-do-mês do início original -- sem isso, a
// renovação ia "andando" o dia-do-mês conforme a data em que o job
// rodasse, em vez de ficar fixa no calendário real do contrato. Pedido
// do usuário em 01/12/2026, revisitando a regra dos "4 ciclos".
function calcularFimCicloAtual(dataInicio, hoje = new Date()) {

  const inicio = new Date(dataInicio);

  if (Number.isNaN(inicio.getTime())) return null;

  // Tudo em UTC, nunca com Date local (getMonth/setMonth) -- dataInicio
  // é salvo como meia-noite UTC, e em America/Sao_Paulo (UTC-3) isso
  // "volta" pro dia/mês anterior em horário local (ex.: 01/10 UTC vira
  // 30/09 21h local). Pra início em dia 1-3 do mês isso MUDA o mês
  // inteiro, não só o dia -- e um clamp de fim de mês feito em cima do
  // dia local errado (ex.: 30 em vez de 1) dá um ciclo inteiro errado,
  // não só 1 dia. Bug relatado em 30/12/2026 (MARCOS, início dia 01/10,
  // calculava fim 01/01 em vez de 01/02 -- ciclo inteiro furado).
  let numeroCiclo = 1;
  let ano = inicio.getUTCFullYear();
  let mes = inicio.getUTCMonth();
  let dia = inicio.getUTCDate();

  while (true) {

    const somaMes = mes + 4;
    const proximoAno = ano + Math.floor(somaMes / 12);
    const proximoMes = ((somaMes % 12) + 12) % 12;

    // Mesmo dia-do-mês do início, 4 meses depois -- só muda quando esse
    // dia não existe no mês de destino (ex.: 31/03 -> 30/06).
    const ultimoDiaProximoMes = new Date(Date.UTC(proximoAno, proximoMes + 1, 0)).getUTCDate();
    const proximoDia = Math.min(dia, ultimoDiaProximoMes);
    const proximoCicloInicio = new Date(Date.UTC(proximoAno, proximoMes, proximoDia));

    // "hoje" ainda está dentro do ciclo atual -- ele termina no MESMO
    // dia-do-mês do início, 4 meses depois (proximoCicloInicio), nunca
    // um dia antes.
    if (proximoCicloInicio > hoje) {

      return { fimCiclo: proximoCicloInicio, numeroCiclo };

    }

    ano = proximoAno;
    mes = proximoMes;
    dia = proximoDia;
    numeroCiclo += 1;

  }

}

module.exports = { calcularFimCicloAtual };
