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

  let numeroCiclo = 1;
  let cicloInicio = new Date(inicio);

  while (true) {

    const proximoCicloInicio = new Date(cicloInicio);
    proximoCicloInicio.setMonth(proximoCicloInicio.getMonth() + 4);

    // "hoje" ainda está dentro do ciclo que começou em cicloInicio --
    // ele só termina no dia anterior ao início do próximo.
    if (proximoCicloInicio > hoje) {

      const fimCiclo = new Date(proximoCicloInicio);
      fimCiclo.setDate(fimCiclo.getDate() - 1);

      return { fimCiclo, numeroCiclo };

    }

    cicloInicio = proximoCicloInicio;
    numeroCiclo += 1;

  }

}

module.exports = { calcularFimCicloAtual };
