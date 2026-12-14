const prisma = require("../config/prisma");
const { emitirAtualizacao } = require("../socket");
const contaPagamentoService = require("../services/contaPagamentoService");
const { kitnetDaReceita, multaJurosPadrao } = require("../services/receitaService");
const diaUtil = require("../utils/diaUtil");

/*
  Recorrência de Receita direto (sem Contrato -- esse já tem seu
  próprio motor em gerarCobrancasRecorrentesJob, mas depende de uma
  tabela que este sistema não usa). Pra cada Receita marcada
  recorrente: true e já PAGA, garante que exista a cobrança do mês
  seguinte (mesmo inquilino/pagador, categoria e valor) -- só gera a
  próxima depois que a atual foi paga, nunca empilha dívida em cima de
  dívida (mesma regra pedida pelo usuário pro motor de Contrato).
*/

function proximoMesMesmoDia(data) {
  const ano = data.getFullYear();
  const mes = data.getMonth();
  const diaOriginal = data.getDate();
  const ultimoDiaProximoMes = new Date(ano, mes + 2, 0).getDate();
  const dia = Math.min(diaOriginal, ultimoDiaProximoMes);
  return new Date(ano, mes + 1, dia);
}

// A descrição de template "Aluguel - 11/2026" ficava copiada igual pra
// cobrança do mês seguinte (ex.: vencendo em dezembro, mas ainda
// escrito "11/2026") -- só troca o "- M/AAAA" do final, se tiver; o
// resto do texto (ex.: "Aluguel") fica igual, pra não estragar uma
// descrição digitada diferente que não siga esse padrão.
function descricaoProximoMes(descricaoAnterior, proximoVencimento) {

  const mesAno = `${proximoVencimento.getMonth() + 1}/${proximoVencimento.getFullYear()}`;

  if (/ - \d{1,2}\/\d{4}$/.test(descricaoAnterior || "")) {
    return descricaoAnterior.replace(/ - \d{1,2}\/\d{4}$/, ` - ${mesAno}`);
  }

  return descricaoAnterior;

}

module.exports = async () => {

  console.log("[JOB] Gerando recorrência de receitas...");

  // contratoId: null é essencial -- esse motor é só pra recorrência SEM
  // contrato (ver comentário acima). Sem esse filtro, ele também pegava
  // receitas que JÁ são do motor de Contrato (cobrancaRecorrenteService)
  // -- aí a cópia do mês seguinte saía sem contratoId (o create() below
  // nunca setou esse campo) e virava uma receita órfã, sem contrato,
  // inquilino ou locador algum, sumida de qualquer relatório filtrado
  // por locador (bug real encontrado em 14/12/2026: 416 receitas assim,
  // R$319 mil, inflando só o card "Pendente" com o filtro "Todos").
  const pagasRecorrentes = await prisma.receita.findMany({
    where: { recorrente: true, status: "PAGA", contratoId: null },
  });

  let criadas = 0;
  let jaExistiam = 0;
  let semVencimento = 0;

  for (const receita of pagasRecorrentes) {

    if (!receita.vencimento) {
      semVencimento++;
      continue;
    }

    // Dia-base vem do vencimento ANTERIOR (que pode já ter sido
    // empurrado por sábado/domingo/feriado) -- sem contrato por trás
    // pra guardar um "dia pretendido" fixo (ver cobrancaRecorrenteService,
    // que usa contrato.diaVencimento), pode deslizar alguns dias com o
    // tempo nesse caminho sem contrato. Aceitável aqui: é o motor menos
    // usado (recorrência de receita avulsa, sem Contrato por trás).
    const feriadosSetRecorrencia = await diaUtil.obterFeriadosSet([
      receita.vencimento.getFullYear(),
      receita.vencimento.getFullYear() + 1,
    ]);
    const proximoVencimento = diaUtil.proximoDiaUtil(
      proximoMesMesmoDia(new Date(receita.vencimento)),
      feriadosSetRecorrencia
    );

    const inicioMesAlvo = new Date(proximoVencimento.getFullYear(), proximoVencimento.getMonth(), 1);
    const inicioMesSeguinte = new Date(proximoVencimento.getFullYear(), proximoVencimento.getMonth() + 1, 1);

    // Taxa é da conta de PAGAMENTO, não do sistema inteiro -- resolve
    // pela kitnet desta receita de novo a cada uma (uma kitnet pode ter
    // conta própria, diferente da padrão do locador -- ver
    // ContaPagamentoService.resolverParaKitnet).
    const kitnetId = await kitnetDaReceita(receita);
    const conta = await contaPagamentoService.resolverParaKitnet(kitnetId, receita.locadorId);
    const taxa = conta?.taxaBoletoValor || 0;

    const valorLiquido = Math.max(0, Math.round((receita.valor - taxa) * 100) / 100);

    // Carrega a multa/juros já usada na receita anterior (pode ter sido
    // ajustada manualmente pra esse inquilino/contrato) -- só recai no
    // padrão da CONTA (já resolvida acima, mesma da taxa) se a anterior
    // nunca teve nenhum valor definido.
    let multaValor = receita.multaValor;
    let jurosValor = receita.jurosValor;
    if (multaValor == null && jurosValor == null) {
      const padrao = multaJurosPadrao(conta);
      multaValor = padrao.multaValor;
      jurosValor = padrao.jurosValor;
    }

    // Checagem + criação dentro de uma transação com trava de banco
    // (advisory lock, por inquilino -- ou por CPF do pagador avulso --
    // liberada sozinha no fim da transação). Sem isso, dois processos
    // rodando esse job ao mesmo tempo (ex.: um backend de debug local
    // esquecido ligado no mesmo banco de produção, bug real de
    // 01/12/2026 com o envio de relatório) podiam os dois ler "não
    // existe ainda" antes de qualquer um criar -- aqui isso seria
    // "Aluguel" duplicado de verdade pro inquilino, não só um e-mail.
    const resultado = await prisma.$transaction(async (tx) => {

      const chaveLock = receita.inquilinoId || receita.pagadorCpf || receita.id;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${chaveLock}))`;

      // Também olha receita ligada por Contrato desse mesmo Inquilino
      // (ver cobrancaRecorrenteService.js, o outro motor de recorrência
      // -- os dois geram "Aluguel" pro mesmo inquilino sem se
      // conhecerem). Sem isso, esse motor duplicava por cima da
      // cobrança que o motor de Contrato já tinha criado pro mês -- foi
      // o que aconteceu em 11/2026, em quase todo contrato ativo.
      const contratosDoInquilino = receita.inquilinoId
        ? await tx.contrato.findMany({
            where: { inquilinoId: receita.inquilinoId },
            select: { id: true },
          })
        : [];

      const where = {
        categoria: receita.categoria,
        // Cancelada não conta como "já existe" -- sem isso, uma
        // duplicata cancelada (ex.: as 29 do apagão de 11/2026) travava
        // pra sempre a geração do mês seguinte, mesmo a cobrança de
        // verdade já tendo sido paga.
        status: { not: "CANCELADA" },
        vencimento: { gte: inicioMesAlvo, lt: inicioMesSeguinte },
        OR: receita.inquilinoId
          ? [
              { inquilinoId: receita.inquilinoId },
              ...(contratosDoInquilino.length > 0
                ? [{ contratoId: { in: contratosDoInquilino.map((c) => c.id) } }]
                : []),
            ]
          : [{ inquilinoId: null }],
      };

      const existentes = await tx.receita.findMany({ where });

      const jaExiste = receita.inquilinoId
        ? existentes.length > 0
        : existentes.some((r) => r.pagadorCpf && r.pagadorCpf === receita.pagadorCpf);

      if (jaExiste) {
        return { criada: false };
      }

      await tx.receita.create({
        data: {
          inquilinoId: receita.inquilinoId,
          locadorId: receita.locadorId,
          pagadorNome: receita.pagadorNome,
          pagadorCpf: receita.pagadorCpf,
          pagadorEmail: receita.pagadorEmail,
          pagadorTelefone: receita.pagadorTelefone,
          categoria: receita.categoria,
          descricao: descricaoProximoMes(receita.descricao, proximoVencimento),
          valor: receita.valor,
          // Carrega o snapshot da receita anterior (mesmo esquema de
          // "copiar o valor" que já faz) -- fallback pro próprio valor
          // em receitas antigas, de antes dessa coluna existir. Ver
          // comentário do campo no schema.prisma.
          valorAluguelReferencia: receita.valorAluguelReferencia ?? receita.valor,
          valorLiquido,
          vencimento: proximoVencimento,
          status: "PENDENTE",
          recorrente: true,
          multaValor,
          jurosValor,
        },
      });

      return { criada: true };

    });

    if (resultado.criada) {
      criadas++;
    } else {
      jaExistiam++;
    }

  }

  if (criadas > 0) emitirAtualizacao("receita");

  console.log(
    `[JOB] Recorrência de receitas: ${criadas} criadas, ${jaExistiam} já existiam, ${semVencimento} sem vencimento (${pagasRecorrentes.length} receitas pagas recorrentes revisadas).`
  );

  return { criadas, jaExistiam, semVencimento, total: pagasRecorrentes.length };

};
