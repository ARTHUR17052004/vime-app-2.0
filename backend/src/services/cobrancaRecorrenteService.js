const prisma = require("../config/prisma");
const { emitirAtualizacao } = require("../socket");
const { multaJurosPadrao, existeAluguelDuplicado } = require("./receitaService");
const contaPagamentoService = require("./contaPagamentoService");

/*
  Núcleo da geração de cobrança de aluguel a partir de um Contrato --
  usado pelo job mensal (gerarCobrancasRecorrentesJob, que roda todo
  dia 20 pra todo contrato ATIVO).

  Desde 11/2026 esse motor gera sempre a cobrança do MÊS SEGUINTE
  (nunca a do mês corrente) -- é a emissão do dia 20 pedida pelo
  usuário: a receita nasce Pendente e sem envio ao banco, com uma
  janela de ~10 dias pra equipe revisar antes do disparo automático do
  dia 01 (ver dispararReceitasBancoJob.js, que é quem realmente manda
  ao banco -- este arquivo só cria o registro local, igual sempre foi).

  Regras:
  - Residência com "Data de Início da Cobrança" no futuro -- não gera
    ainda.
  - Contrato termina (dataFim) antes do vencimento que essa cobrança
    teria? Não gera -- cobraria um período em que o contrato já não
    está mais vigente (regra dos 4 meses do contrato).
  - Já existe cobrança de Aluguel pro mês seguinte (qualquer status)?
    Não duplica.
  - Alguma cobrança de Aluguel do contrato ainda não paga? Não empilha
    mais uma em cima -- espera essa ser quitada primeiro.
*/

const gerarCobrancaParaContrato = async (contrato) => {

  const hoje = new Date();

  // Sempre o mês seguinte ao de hoje -- é esse 1 mês de antecedência
  // (gerar dia 20, vencimento só no mês que vem) que garante a
  // cobrança nunca nascer com vencimento já no passado.
  const proximoMes = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 1);
  const ano = proximoMes.getFullYear();
  const mes = proximoMes.getMonth(); // 0-indexed

  const inicioMes = new Date(ano, mes, 1);

  const unidade =
    contrato.unidade ||
    (contrato.unidadeId
      ? await prisma.unidade.findUnique({ where: { id: contrato.unidadeId } })
      : null);

  if (unidade?.dataInicioCobranca && unidade.dataInicioCobranca > hoje) {
    return { criada: false, motivo: "aindaNaoIniciou" };
  }

  const ultimoDiaDoMes = new Date(ano, mes + 1, 0).getDate();
  const dia = Math.min(contrato.diaVencimento || 1, ultimoDiaDoMes);

  // Vencimento NUNCA desloca por sábado/domingo/feriado -- é sempre o
  // dia puro do contrato (conta atraso corrido a partir dele, mesmo em
  // fim de semana). O deslocamento por dia útil é só pras ações DEPOIS
  // do vencimento (corte de água/energia, em diaUtil.adicionarDiasUteis,
  // usado em verificarAtrasoCorteJob.js) -- esclarecido pelo usuário em
  // 30/12/2026, revertendo o que tinha sido pedido (equivocadamente
  // pro vencimento em si) em 23/11/2026.
  const vencimento = new Date(ano, mes, dia);

  if (contrato.dataFim && new Date(contrato.dataFim) < vencimento) {
    return { criada: false, motivo: "contratoEncerraAntes" };
  }

  // Multa/juros vêm da CONTA que vai processar essa cobrança (mesma
  // resolução de kitnet->conta própria, senão a do locador) -- não do
  // locador direto, porque é a conta/banco que de fato cobra esse
  // percentual, e um locador pode ter mais de uma conta com valores
  // diferentes.
  const contaDoContrato = await contaPagamentoService.resolverParaKitnet(contrato.kitnetId, contrato.locadorId);
  const { multaValor, jurosValor } = multaJurosPadrao(contaDoContrato);

  // Checagem + criação dentro de uma transação com trava de banco
  // (advisory lock, liberada sozinha no fim da transação) -- sem isso,
  // dois processos rodando esse job ao mesmo tempo (foi exatamente o
  // que aconteceu em 01/12/2026 com o envio de relatório: um backend
  // de debug local esquecido ligado, batendo no mesmo banco de
  // produção) podiam os dois ler "não existe ainda" antes de qualquer
  // um criar, e cada um gerar sua própria cobrança -- só que aqui
  // seria "Aluguel" duplicado pro inquilino, não só um e-mail em dobro.
  // A trava é por inquilino (ou pelo contrato, se avulso sem
  // inquilino) -- só serializa quem disputaria a MESMA cobrança, nunca
  // trava contratos de inquilinos diferentes entre si.
  return prisma.$transaction(async (tx) => {

    const chaveLock = contrato.inquilinoId || contrato.id;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${chaveLock}))`;

    // existeAluguelDuplicado (receitaService.js) é a ÚNICA checagem de
    // verdade pra "já existe Aluguel esse mês" -- cruza Contrato e
    // Inquilino do mesmo jeito que a criação manual usa, pra nunca
    // mais divergir feito antes (foi exatamente essa divergência que
    // causou 29 "Aluguel" duplicados em 11/2026). Roda com `tx` pra
    // enxergar (e travar contra) qualquer criação concorrente.
    const jaTemEsteMes = await existeAluguelDuplicado({
      categoria: "Aluguel",
      vencimento: inicioMes,
      contratoId: contrato.id,
    }, {}, tx);

    if (jaTemEsteMes) {
      return { criada: false, motivo: "jaExiste" };
    }

    // Regra à parte (não é sobre "já existe esse mês", é sobre "ainda
    // não quitou um mês anterior") -- continua olhando todas as
    // receitas do contrato/inquilino, não só o mês alvo. Cancelada
    // nunca conta como pendente (não é cobrança "em aberto" nenhuma --
    // sem isso, uma duplicata cancelada travava pra sempre a geração
    // do mês seguinte).
    const receitasDoContrato = await tx.receita.findMany({
      where: {
        categoria: "Aluguel",
        status: { not: "CANCELADA" },
        OR: [
          { contratoId: contrato.id },
          ...(contrato.inquilinoId ? [{ inquilinoId: contrato.inquilinoId }] : []),
        ],
      },
    });

    const temPendente = receitasDoContrato.some((r) => r.status !== "PAGA");

    if (temPendente) {
      return { criada: false, motivo: "aguardandoPagamento" };
    }

    const receita = await tx.receita.create({
      data: {
        contratoId: contrato.id,
        categoria: "Aluguel",
        descricao: `Aluguel - ${mes + 1}/${ano}`,
        valor: contrato.valorAluguel,
        // Snapshot do aluguel no momento da criação -- ver comentário
        // do campo no schema.prisma. Sem isso, um reajuste de aluguel
        // depois desse mês já ter sido cobrado contamina o relatório
        // retroativamente (bug real: Vinicius Verissimo e Marcio da
        // Silva Carvalho, achado em 11/12/2026).
        valorAluguelReferencia: contrato.valorAluguel,
        vencimento,
        status: "PENDENTE",
        // Rede de segurança (pedido do usuário em 01/12/2026, depois de
        // achar contratos sem a próxima cobrança gerada): o outro motor
        // de recorrência (gerarRecorrenciaReceitasJob, por flag) já
        // confere contra receita de Contrato antes de criar qualquer
        // coisa, então marcar recorrente aqui nunca duplica -- só dá
        // uma segunda chance de gerar o mês seguinte se este motor, por
        // algum motivo, não pegar o contrato na janela de dias 20-30.
        recorrente: true,
        multaValor,
        jurosValor,
      },
    });

    emitirAtualizacao("receita");

    return { criada: true, receita };

  });

};

module.exports = {
  gerarCobrancaParaContrato,
};
