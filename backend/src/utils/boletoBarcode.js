/*
  Converte a "linha digitável" (47 dígitos, a que o banco sempre devolve)
  no código de barras de 44 dígitos, e esse código de barras nos módulos
  (largura de cada barra/espaço) do padrão Interleaved 2 of 5 -- o
  padrão usado em TODO boleto bancário brasileiro (FEBRABAN).

  Não recalcula nenhum dígito verificador -- os DVs da linha digitável já
  vieram prontos e validados do banco (BB) no registro do boleto; aqui só
  reorganiza os mesmos dígitos na ordem do código de barras.
*/

const apenasDigitos = (valor) => (valor || "").replace(/\D/g, "");

// Layout oficial da linha digitável (47 dígitos, 0-indexado):
// Campo 1 (0-9):   banco(0-2) + moeda(3) + campoLivre1(4-8) + DV1(9)
// Campo 2 (10-20): campoLivre2(10-19) + DV2(20)
// Campo 3 (21-31): campoLivre3(21-30) + DV3(31)
// DV geral do código de barras: posição 32
// Fator de vencimento + valor: posições 33-46 (4 + 10 dígitos)
function linhaParaCodigoBarras(linhaDigitavel) {

  const d = apenasDigitos(linhaDigitavel);

  if (d.length !== 47) {
    throw new Error(`Linha digitável inválida: esperado 47 dígitos, recebido ${d.length}.`);
  }

  const banco = d.slice(0, 3);
  const moeda = d.slice(3, 4);
  const campoLivre1 = d.slice(4, 9);
  const campoLivre2 = d.slice(10, 20);
  const campoLivre3 = d.slice(21, 31);
  const dvGeral = d.slice(32, 33);
  const fatorValor = d.slice(33, 47); // fator de vencimento (4) + valor (10)

  const codigoBarras =
    banco + moeda + dvGeral + fatorValor + campoLivre1 + campoLivre2 + campoLivre3;

  if (codigoBarras.length !== 44) {
    throw new Error(`Falha ao montar código de barras: ${codigoBarras.length} dígitos (esperado 44).`);
  }

  return codigoBarras;

}

// Tabela padrão Interleaved 2 of 5: cada dígito vira 5 elementos
// (barra/espaço alternando), N = módulo estreito, W = módulo largo --
// sempre exatamente 2 "W" em cada dígito. Tabela idêntica em qualquer
// implementação ITF (usada tanto pro dígito das barras quanto pro dos
// espaços, interleaved).
const TABELA_ITF = {
  "0": "NNWWN",
  "1": "WNNNW",
  "2": "NWNNW",
  "3": "WWNNN",
  "4": "NNWNW",
  "5": "WNWNN",
  "6": "NWWNN",
  "7": "NNNWW",
  "8": "WNNWN",
  "9": "NWNWN",
};

// Retorna a sequência de módulos a desenhar: cada item é
// { tipo: "barra"|"espaco", largura: "N"|"W" }, já incluindo guarda de
// início e fim -- pronta pra desenhar retângulo por retângulo.
function codigoBarrasParaModulos(codigoBarras) {

  const d = apenasDigitos(codigoBarras);

  if (d.length !== 44 || d.length % 2 !== 0) {
    throw new Error(`Código de barras inválido: ${d.length} dígitos (esperado 44, par).`);
  }

  const modulos = [];

  // Guarda de início: barra-espaço-barra-espaço, todos estreitos.
  modulos.push(
    { tipo: "barra", largura: "N" },
    { tipo: "espaco", largura: "N" },
    { tipo: "barra", largura: "N" },
    { tipo: "espaco", largura: "N" }
  );

  for (let i = 0; i < d.length; i += 2) {

    const padraoBarras = TABELA_ITF[d[i]];
    const padraoEspacos = TABELA_ITF[d[i + 1]];

    if (!padraoBarras || !padraoEspacos) {
      throw new Error(`Dígito inválido no código de barras: "${d[i]}${d[i + 1]}".`);
    }

    for (let j = 0; j < 5; j++) {
      modulos.push({ tipo: "barra", largura: padraoBarras[j] });
      modulos.push({ tipo: "espaco", largura: padraoEspacos[j] });
    }

  }

  // Guarda de fim: barra larga - espaço estreito - barra estreita.
  modulos.push(
    { tipo: "barra", largura: "W" },
    { tipo: "espaco", largura: "N" },
    { tipo: "barra", largura: "N" }
  );

  return modulos;

}

module.exports = { linhaParaCodigoBarras, codigoBarrasParaModulos };
