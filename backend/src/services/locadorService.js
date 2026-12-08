const prisma = require("../config/prisma");
const campoObrigatorioService = require("./campoObrigatorioService");
const { validarTelefone, validarDocumento } = require("../utils/validadores");
const auditoriaService = require("./auditoriaService");
const logService = require("./logService");

// asaasToken é uma credencial de API de verdade -- não pode ficar
// gravado em texto puro dentro do log de auditoria (mesmo padrão do
// contratoService.semArquivo, que tira o PDF/foto antes de logar).
function semToken(locador) {
  if (!locador) return locador;
  const { asaasToken, ...resto } = locador;
  return resto;
}

const validar = (dados) => {

  if (dados.telefone && !validarTelefone(dados.telefone)) {
    throw new Error("Telefone inválido.");
  }

  if (dados.documento && !validarDocumento(dados.documento)) {
    throw new Error(
      dados.tipoPessoa === "PJ" ? "CNPJ inválido." : "CPF/CNPJ inválido."
    );
  }

};

// Aceita "10,5" (vírgula, formato brasileiro) e "10.5" (ponto). Number("10,5")
// dá NaN, e o Prisma grava NaN em coluna Float como NULL sem avisar --
// foi assim que taxaAdministracao/multa/juros sumiam silenciosamente.
const paraNumero = (v) => {
  if (v === "" || v === null || v === undefined) return 0;
  const n = Number(String(v).replace(",", "."));
  return Number.isNaN(n) ? 0 : n;
};

// Diferente de paraNumero: aqui "vazio" precisa continuar vazio (null),
// não virar 0 -- é o que sinaliza "vencimento rotativo, no dia do
// cadastro" pras Residências desse locador.
const paraInteiroOuNull = (v) => {
  if (v === "" || v === null || v === undefined) return null;
  const n = parseInt(v, 10);
  return Number.isNaN(n) ? null : n;
};

// Só id+nome, de TODOS os locadores, sem filtro nenhum -- usado pelo
// seletor de "locador de trabalho" (Gerência/Operador escolhendo ARA ou
// SH pra focar a visão). Não pode respeitar usuario.locadorId: é
// exatamente esse filtro que a pessoa está tentando trocar através dele.
const listarOpcoes = () => {
  return prisma.locador.findMany({
    select: { id: true, nome: true },
    orderBy: { nome: "asc" },
  });
};

const listar = (usuario) => {
  return prisma.locador.findMany({
    where: usuario?.locadorId ? { id: usuario.locadorId } : {},
    include: {
      unidades: true,
      contaPagamento: { select: { id: true, nome: true, provider: true } },
    },
    orderBy: {
      createdAt: "desc",
    },
  });
};

const criar = async (dados, autor = null) => {

  validar(dados);
  await campoObrigatorioService.validar('locador', dados);

  const locador = await prisma.locador.create({
    data: {
      tipoPessoa: dados.tipoPessoa,
      nome: dados.nome,
      cpfCnpj: dados.documento,
      email: dados.email,
      telefone: dados.telefone,
      banco: dados.banco,
      agencia: dados.agencia,
      conta: dados.conta,
      pix: dados.pix,

      taxaAdministracao: paraNumero(dados.taxaAdministracao),
      multa: paraNumero(dados.multa),
      juros: paraNumero(dados.juros),

      diaVencimentoPadrao: paraInteiroOuNull(dados.diaVencimentoPadrao),

      observacoes: dados.observacoes,

      asaasToken: dados.asaasToken || null,
      asaasWalletId: dados.asaasWalletId || null,

      // Conta genérica da tela "Contas" -- de qual banco (Asaas, BB...)
      // as cobranças desse locador saem. undefined = campo nem veio no
      // form, não mexe; "" (opção "usar a padrão do sistema") vira null.
      ...(dados.contaPagamentoId !== undefined && {
        contaPagamentoId: dados.contaPagamentoId || null,
      }),
    },
  });

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "LOCADORES",
    registroId: locador.id,
    acao: "CRIAR",
    valorAnterior: null,
    valorNovo: semToken(locador)
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "LOCADORES",
    acao: "CRIAR",
    descricao: `Locador "${locador.nome}" cadastrado por ${autor?.nome || "Sistema"}.`
  });

  return locador;
};

const atualizar = async (id, dados, autor = null) => {

  validar(dados);

  // Atualização parcial não pode reprovar por "faltar" um campo que já
  // está preenchido desde a criação -- valida o resultado final
  // (atual + alterações), não só o pedaço enviado nesta chamada.
  const atual = await prisma.locador.findUnique({ where: { id } });
  await campoObrigatorioService.validar('locador', { ...atual, ...dados });

  const locador = await prisma.locador.update({
    where: {
      id,
    },
    data: {
      tipoPessoa: dados.tipoPessoa,
      nome: dados.nome,
      cpfCnpj: dados.documento,
      email: dados.email,
      telefone: dados.telefone,
      banco: dados.banco,
      agencia: dados.agencia,
      conta: dados.conta,
      pix: dados.pix,

      taxaAdministracao: paraNumero(dados.taxaAdministracao),
      multa: paraNumero(dados.multa),
      juros: paraNumero(dados.juros),

      diaVencimentoPadrao: paraInteiroOuNull(dados.diaVencimentoPadrao),

      observacoes: dados.observacoes,

      asaasToken: dados.asaasToken || null,
      asaasWalletId: dados.asaasWalletId || null,

      ...(dados.contaPagamentoId !== undefined && {
        contaPagamentoId: dados.contaPagamentoId || null,
      }),
    },
  });

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "LOCADORES",
    registroId: locador.id,
    acao: "ATUALIZAR",
    valorAnterior: semToken(atual),
    valorNovo: semToken(locador)
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "LOCADORES",
    acao: "ATUALIZAR",
    descricao: `Locador "${locador.nome}" atualizado por ${autor?.nome || "Sistema"}.`
  });

  return locador;
};

const remover = async (id, autor = null) => {

  const alvo = await prisma.locador.findUnique({ where: { id } });

  const removido = await prisma.locador.delete({
    where: {
      id,
    },
  });

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "LOCADORES",
    registroId: id,
    acao: "EXCLUIR",
    valorAnterior: semToken(alvo),
    valorNovo: null
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "LOCADORES",
    acao: "EXCLUIR",
    descricao: `Locador "${alvo?.nome || id}" excluído por ${autor?.nome || "Sistema"}.`
  });

  return removido;

};

module.exports = {
  listar,
  listarOpcoes,
  criar,
  atualizar,
  remover,
};