const energiaService = require('../services/energiaService');

/*
  Rede de Energia -- roda todo dia, lê o consumo de cada kitnet com
  disjuntor conectado e gera sozinha a receita "Excedente" de quem já
  passou do limite combinado (pedido do usuário em 03/12/2026). Nunca
  corta a energia sozinho -- isso continua dependendo da vistoria de
  corte já existente no sistema, atendida manualmente.
*/
module.exports = async () => {

  console.log('[JOB] Verificando excedente de energia...');

  const resultado = await energiaService.gerarCobrancasExcedente();

  if (resultado.motivo === 'precoNaoConfigurado') {
    console.log('[JOB] Excedente de energia: preço por kWh ainda não configurado (Configurações > Rede de Energia) -- nada gerado.');
    return resultado;
  }

  console.log(
    `[JOB] Excedente de energia: ${resultado.geradas} cobrança(s) gerada(s) de ${resultado.total} kitnet(s) com disjuntor e limite configurados.`
  );

  if (resultado.erros?.length > 0) {
    console.error(`[JOB] Excedente de energia: ${resultado.erros.length} kitnet(s) com erro ao consultar/gerar:`, resultado.erros);
  }

  return resultado;

};
