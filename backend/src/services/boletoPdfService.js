const { jsPDF } = require("jspdf");
const prisma = require("../config/prisma");
const { linhaParaCodigoBarras, codigoBarrasParaModulos } = require("../utils/boletoBarcode");

/*
  Gera o PDF do boleto do BB por conta própria -- o BB não devolve um
  PDF pronto no registro (só a linha digitável/QR Code), e a "segunda
  via" dele (boleto.apps.bb.com.br) é uma página interativa (SPA), não
  um arquivo, então a Meta recusa mandar ela como anexo de documento no
  WhatsApp. Esse serviço desenha o boleto no layout padrão (ficha de
  compensação) com os mesmos dados que o BB já devolveu no registro --
  o código de barras/linha digitável são os mesmos que valem pra pagar,
  só o desenho do papel que é nosso.
*/

function formatarMoeda(valor) {
  return Number(valor || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 });
}

function formatarData(data) {
  if (!data) return "-";
  return new Date(data).toLocaleDateString("pt-BR", { timeZone: "UTC" });
}

// Agrupamento padrão de exibição da linha digitável: 5.5 / 5.6 / 5.6 / 1 / 14.
function formatarLinhaDigitavel(linha) {

  const d = (linha || "").replace(/\D/g, "");

  if (d.length !== 47) return linha || "";

  const c1 = `${d.slice(0, 5)}.${d.slice(5, 10)}`;
  const c2 = `${d.slice(10, 15)}.${d.slice(15, 21)}`;
  const c3 = `${d.slice(21, 26)}.${d.slice(26, 32)}`;
  const c4 = d.slice(32, 33);
  const c5 = d.slice(33, 47);

  return `${c1}  ${c2}  ${c3}  ${c4}  ${c5}`;

}

// Busca a mesma combinação de dados que gatewayPagamentoService usa pra
// montar o boleto -- inquilino OU pagador avulso.
function resolverPagador(receita) {

  const inquilino = receita.inquilino || receita.contrato?.inquilino;

  if (inquilino) {
    return {
      nome: inquilino.nome,
      cpfCnpj: inquilino.cpf,
      endereco: enderecoUnidade(receita.contrato?.unidade || inquilino.kitnet?.unidade),
    };
  }

  if (receita.pagadorNome) {
    return {
      nome: receita.pagadorNome,
      cpfCnpj: receita.pagadorCpf,
      endereco: "-",
    };
  }

  return { nome: "-", cpfCnpj: "-", endereco: "-" };

}

function enderecoUnidade(unidade) {
  if (!unidade) return "-";
  const partes = [
    [unidade.logradouro, unidade.numero].filter(Boolean).join(", "),
    unidade.bairro,
    [unidade.cidade, unidade.uf].filter(Boolean).join("/"),
  ].filter(Boolean);
  return partes.join(" - ") || "-";
}

function resolverBeneficiario(receita) {

  const conta = receita.contaPagamento;
  const locador = conta?.locadorDono;
  const credenciais = conta?.credenciais || {};

  return {
    nome: locador?.nome || conta?.nome || "VIME",
    cpfCnpj: locador?.cpfCnpj || "-",
    // Mesmo fallback pro .env que BBApi.obterConfig() usa -- essa conta
    // pode não ter agência/conta salvas em credenciais (conta única
    // ainda configurada só via variável de ambiente).
    agencia: credenciais.agenciaBeneficiario || process.env.BB_AGENCIA || "-",
    conta: credenciais.contaBeneficiario || process.env.BB_CONTA || "-",
  };

}

// Desenha o código de barras (Interleaved 2 of 5) como uma sequência de
// retângulos preenchidos -- largura de cada módulo proporcional ao
// padrão N (estreito) / W (largo ≈ 2,5x), altura fixa de 13mm (padrão
// FEBRABAN pra código de barras de boleto).
function desenharCodigoBarras(doc, codigoBarras, { x, y, alturaMm = 13, moduloMm = 0.3 }) {

  const modulos = codigoBarrasParaModulos(codigoBarras);
  const larguraModulo = { N: moduloMm, W: moduloMm * 2.5 };

  let cursor = x;

  for (const modulo of modulos) {

    const largura = larguraModulo[modulo.largura];

    if (modulo.tipo === "barra") {
      doc.setFillColor(0, 0, 0);
      doc.rect(cursor, y, largura, alturaMm, "F");
    }

    cursor += largura;

  }

  return cursor - x; // largura total desenhada, em mm

}

async function gerarBoletoBBPdfBuffer(receitaId) {

  const receita = await prisma.receita.findUnique({
    where: { id: receitaId },
    include: {
      contrato: { include: { inquilino: true, kitnet: true, unidade: true } },
      inquilino: { include: { kitnet: { include: { unidade: true } } } },
      contaPagamento: { include: { locadorDono: true } },
    },
  });

  if (!receita) {
    throw new Error("Cobrança não encontrada.");
  }

  if (receita.gatewayProvider !== "BB" || !receita.linhaDigitavel) {
    throw new Error("Essa cobrança não tem um boleto do BB registrado.");
  }

  const codigoBarras = linhaParaCodigoBarras(receita.linhaDigitavel);
  const pagador = resolverPagador(receita);
  const beneficiario = resolverBeneficiario(receita);

  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const margin = 10;
  const largura = doc.internal.pageSize.getWidth() - margin * 2;
  let y = margin;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text("Banco do Brasil", margin, y + 6);
  doc.setFontSize(14);
  doc.text("001-9", margin + 60, y + 6);
  doc.setFontSize(11);
  doc.text(formatarLinhaDigitavel(receita.linhaDigitavel), margin + 90, y + 6);
  y += 10;
  doc.setLineWidth(0.3);
  doc.line(margin, y, margin + largura, y);

  // Linha auxiliar: rótulo + valor, reaproveitada em cada campo da
  // ficha (igual qualquer boleto de verdade: rótulo pequeno em cima,
  // valor maior embaixo, dentro de uma "caixa" separada por linhas).
  function campo(rotulo, valor, x, yAtual, larguraCampo, { negrito = false, tamanho = 10 } = {}) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.5);
    doc.text(rotulo, x + 1, yAtual + 3);
    doc.setFont("helvetica", negrito ? "bold" : "normal");
    doc.setFontSize(tamanho);
    doc.text(String(valor ?? "-"), x + 1, yAtual + 8, { maxWidth: larguraCampo - 2 });
  }

  y += 3;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text(`Beneficiário: ${beneficiario.nome}  --  CNPJ/CPF: ${beneficiario.cpfCnpj}`, margin, y + 5);
  y += 10;

  const alturaLinhaCampos = 12;
  doc.rect(margin, y, largura, alturaLinhaCampos);
  doc.line(margin + largura * 0.25, y, margin + largura * 0.25, y + alturaLinhaCampos);
  doc.line(margin + largura * 0.62, y, margin + largura * 0.62, y + alturaLinhaCampos);

  campo("Agência/Código Beneficiário", `${beneficiario.agencia} / ${beneficiario.conta}`, margin, y, largura * 0.25);
  campo("Nosso Número", receita.gatewayReferencia || "-", margin + largura * 0.25, y, largura * 0.37);
  campo("Data de Vencimento", formatarData(receita.vencimento), margin + largura * 0.62, y, largura * 0.38, { negrito: true });
  y += alturaLinhaCampos;

  doc.rect(margin, y, largura, alturaLinhaCampos);
  doc.line(margin + largura * 0.7, y, margin + largura * 0.7, y + alturaLinhaCampos);
  campo("Data do Documento", formatarData(receita.cobrancaEnviadaEm || new Date()), margin, y, largura * 0.7);
  campo("Valor do Documento", `R$ ${formatarMoeda(receita.valor)}`, margin + largura * 0.7, y, largura * 0.3, { negrito: true, tamanho: 12 });
  y += alturaLinhaCampos;

  const alturaInstrucoes = 20;
  doc.rect(margin, y, largura, alturaInstrucoes);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.5);
  doc.text("Instruções", margin + 1, y + 3);
  doc.setFontSize(8.5);
  doc.text(
    doc.splitTextToSize(
      `Pagável em qualquer banco até a data de vencimento. ${receita.descricao || ""}`.trim(),
      largura - 4
    ),
    margin + 1,
    y + 8
  );
  y += alturaInstrucoes;

  doc.rect(margin, y, largura, alturaLinhaCampos);
  campo("Pagador", `${pagador.nome}  --  CPF/CNPJ: ${pagador.cpfCnpj || "-"}  --  ${pagador.endereco}`, margin, y, largura, { tamanho: 9 });
  y += alturaLinhaCampos + 6;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.text("Autenticação mecânica / Ficha de Compensação", margin, y);
  y += 6;

  desenharCodigoBarras(doc, codigoBarras, { x: margin, y, alturaMm: 13 });
  y += 17;

  if (receita.pixCopiaECola) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.text("Pix Copia e Cola:", margin, y);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.5);
    doc.text(doc.splitTextToSize(receita.pixCopiaECola, largura), margin, y + 4);
  }

  return Buffer.from(doc.output("arraybuffer"));

}

module.exports = { gerarBoletoBBPdfBuffer };
