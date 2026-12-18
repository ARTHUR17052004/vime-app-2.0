const prisma = require("../config/prisma");
const notificacaoService = require("../services/notificacaoService");

// Uma kitnet pode ter mais de um inquilino/contrato ao mesmo tempo
// (república, por exemplo). Antes de marcar ela como vazia por causa da
// saída de UM inquilino/contrato, confere se não sobrou outro ativo --
// senão o sistema mostrava "vazia" com gente ainda morando lá, só
// porque um dos vários saiu.
const kitnetAindaOcupada = async (kitnetId, { ignorarInquilinoId, ignorarContratoId } = {}) => {

  const outroInquilino = await prisma.inquilino.findFirst({
    where: {
      kitnetId,
      ativo: true,
      ...(ignorarInquilinoId ? { id: { not: ignorarInquilinoId } } : {}),
    },
  });

  if (outroInquilino) return true;

  // Excluir o inquilino (onDelete: Cascade) também apaga o(s) contrato(s)
  // dele junto -- sem filtrar por inquilinoId aqui, essa query achava o
  // próprio contrato do inquilino sendo excluído (ainda ATIVO nesse
  // instante, antes do delete em cascata acontecer) e achava que
  // "sobrou" outro contrato, deixando a kitnet presa como OCUPADA pra
  // sempre depois de excluir o único inquilino dela. MAS só filtra por
  // inquilinoId aqui quando NÃO veio um ignorarContratoId junto --
  // quem já sabe qual contrato específico está excluindo
  // (contratoService.remover/encerrar) não deve ignorar TODOS os
  // contratos desse inquilino, senão um OUTRO contrato ativo de
  // verdade do mesmo inquilino nessa kitnet (ex.: contrato corrigido e
  // recriado, caso comum ao consertar um cadastro errado) é descartado
  // por engano e a kitnet vira "vazia" com inquilino morando lá ainda.
  // Bug relatado pelo usuário em 18/12/2026 (kitnet 02 VIME I: contrato
  // antigo de uma inquilina foi excluído e a kitnet virou DISPONIVEL
  // mesmo o contrato atual dela continuando ATIVO).
  const outroContrato = await prisma.contrato.findFirst({
    where: {
      kitnetId,
      status: { in: ["ATIVO", "PENDENTE"] },
      ...(ignorarContratoId ? { id: { not: ignorarContratoId } } : {}),
      ...(ignorarInquilinoId && !ignorarContratoId ? { inquilinoId: { not: ignorarInquilinoId } } : {}),
    },
  });

  return Boolean(outroContrato);

};

// Mesma ideia pro inquilino: só desativa se ele não tiver outro
// contrato em andamento (ex.: renovação que já gerou um contrato novo
// antes do antigo ser encerrado/excluído).
const inquilinoTemOutroContratoAtivo = async (inquilinoId, { ignorarContratoId } = {}) => {

  const outroContrato = await prisma.contrato.findFirst({
    where: {
      inquilinoId,
      status: { in: ["ATIVO", "PENDENTE"] },
      ...(ignorarContratoId ? { id: { not: ignorarContratoId } } : {}),
    },
  });

  return Boolean(outroContrato);

};

// Toda vez que uma kitnet fica vazia de verdade (sem ninguém mais
// morando), gera sozinha uma vistoria de entrega pro Zelador validar em
// que estado ela ficou -- já nasce Pendente (urgente, não espera a
// janela normal de Programada -> Pendente) mas com as mesmas 72h de
// prazo que o resto do sistema usa antes de virar Atrasada (ver
// atualizarStatusVistoriasJob.js) -- nascer com dataProxima = agora
// virava Atrasada na hora, sem nenhum tempo de verdade pra ir resolver.
const gerarVistoriaDeEntrega = async (kitnetId) => {

  try {

    const kitnet = await prisma.kitnet.findUnique({
      where: { id: kitnetId },
      include: { unidade: true },
    });

    if (!kitnet || kitnet.status !== "DISPONIVEL") return false;

    // Evita duplicar: já existe QUALQUER vistoria de entrega pra essa
    // MESMA vacância (criada depois de vazioDesde), aberta OU já
    // REALIZADA? De propósito sem filtrar por status -- bug encontrado
    // em 16/12/2026 (VIME VII 01, VIME V 14, VIME VI 06): filtrar só as
    // abertas aqui fazia o job de segurança (verificarVistoriasOrfasJob,
    // de hora em hora) gerar uma vistoria NOVA toda vez que a anterior
    // virava REALIZADA mas a kitnet continuava vazia esperando inquilino
    // -- a VIME VII 01 chegou a acumular 8 vistorias de entrega pra uma
    // vacância só, cada uma com seu próprio prazo de 72h contado da
    // hora que foi criada, nada a ver com a vacância real (vazioDesde),
    // dando a impressão de "vistoria mais recente que a vacância". Uma
    // inspeção de entrega só precisa acontecer 1x por vacância -- feita
    // ou não, não nasce outra até a kitnet ocupar e esvaziar de novo.
    const jaExiste = await prisma.vistoria.findFirst({
      where: {
        kitnetId,
        categoria: "Entrega de kitnet vazia",
        ...(kitnet.vazioDesde ? { createdAt: { gte: kitnet.vazioDesde } } : {}),
      },
    });

    if (jaExiste) return false;

    const nomeKitnet = kitnet.nome || `Kitnet ${kitnet.numero}`;
    const nomeUnidade = kitnet.unidade?.nome || "residência";
    const agora = new Date();

    // Endereço completo da residência -- pra quem vai até lá não
    // precisar abrir a Residência só pra descobrir onde fica.
    const u = kitnet.unidade || {};
    const endereco = [
      [u.logradouro, u.numero].filter(Boolean).join(", "),
      u.complemento,
      u.bairro,
      [u.cidade, u.uf].filter(Boolean).join("/"),
    ].filter(Boolean).join(" -- ") || null;

    // Responsável já nasce com um zelador de verdade escolhido (o
    // primeiro ativo), pra bater com as opções do seletor da tela --
    // "Zelador" genérico só se ainda não tiver nenhum cadastrado.
    const primeiroZelador = await prisma.usuario.findFirst({
      where: { ativo: true, perfil: { nome: "ZELADOR" } },
      orderBy: { nome: "asc" },
      select: { nome: true },
    });

    const vistoria = await prisma.vistoria.create({
      data: {
        titulo: `Vistoria de entrega - ${nomeKitnet} (${nomeUnidade})`,
        descricao: `Gerada automaticamente: a kitnet acabou de ficar vazia. Precisa ir até lá fazer a visita e a manutenção necessária antes de disponibilizar pro próximo inquilino.${endereco ? `\n\nEndereço: ${endereco}` : ""}`,
        unidadeId: kitnet.unidadeId,
        kitnetId: kitnet.id,
        categoria: "Entrega de kitnet vazia",
        criticidade: "Alta",
        responsavel: primeiroZelador?.nome || "Zelador",
        status: "PENDENTE",
        data: agora,
        dataProxima: new Date(agora.getTime() + 72 * 60 * 60 * 1000),
        // Sem isso, "Periodicidade" (quando marcada obrigatória em
        // Campos Obrigatórios) travava QUALQUER vistoria de entrega
        // automática na hora de concluir -- vistoriaService.atualizar
        // valida o registro inteiro (anterior + alterações), e essa
        // vistoria nascia sem esse campo por ser criada direto aqui
        // (fora de vistoriaService.criar, que já preenche isso em todo
        // outro lugar, ex.: verificarAtrasoCorteJob.js). "Única" = não
        // repete, mesmo padrão das outras vistorias automáticas de
        // uma vez só. Bug relatado pelo usuário Edson em 02/12/2026.
        periodicidade: "Única",
      },
    });

    // Título próprio (não "Nova vistoria") de propósito -- vira um tipo
    // separado em Administração > Notificações, e o frontend usa esse
    // mesmo título pra saber quando tocar o alerta mais forte (ver
    // somNotificacao.js) e destacar com um ícone diferente na lista.
    await notificacaoService.criar({
      origem: "SISTEMA",
      titulo: "Vistoria urgente: kitnet vazia",
      mensagem: await notificacaoService.renderizarMensagem(
        'VISTORIA_ENTREGA_VAZIA',
        { kitnet: nomeKitnet, unidade: nomeUnidade, endereco: endereco || '' },
        `🔑🚨 ${nomeKitnet} (${nomeUnidade}) acabou de ficar vazia!${endereco ? ` (${endereco})` : ""} Vai lá conferir a entrega assim que puder.`
      ),
      link: `/vistorias/${vistoria.id}`,
    });

    return true;

  } catch (erro) {

    // Nunca pode travar o fluxo (encerrar contrato, excluir inquilino...)
    // por causa disso -- só loga.
    console.error("[vistoria-automatica] Falha ao gerar vistoria de entrega:", erro.message);
    return false;

  }

};

// Espelho de gerarVistoriaDeEntrega: quando a kitnet deixa de estar
// vazia (ganhou morador de novo, ou foi pra manutenção) antes da
// vistoria de entrega automática ter sido Realizada, ela ficava presa
// Pendente/Atrasada pra sempre -- a kitnet já tem morador e a vistoria
// não faz mais sentido (bug relatado em 19/11/2026: kitnet 22 da
// VIME I ocupada e com a receita paga, mas ainda com "Vistoria de
// entrega" em aberto de quando ficou vazia antes). Chamado pela
// extensão do Prisma Client (config/prisma.js) sempre que o status sai
// de DISPONIVEL, não importa por qual service mudou (mesmo chokepoint
// que já mantém vazioDesde em dia).
const cancelarVistoriaDeEntrega = async (kitnetId) => {

  try {

    const abertas = await prisma.vistoria.findMany({
      where: {
        kitnetId,
        categoria: "Entrega de kitnet vazia",
        status: { notIn: ["REALIZADA", "CANCELADA"] },
      },
      select: { id: true, observacoes: true },
    });

    for (const vistoria of abertas) {

      await prisma.vistoria.update({
        where: { id: vistoria.id },
        data: {
          status: "CANCELADA",
          observacoes: `${vistoria.observacoes ? vistoria.observacoes + "\n\n" : ""}CANCELADA POR VAGÂNCIA ENCERRADA -- a kitnet voltou a ficar ocupada (ou foi pra manutenção) antes dessa vistoria de entrega ser realizada.`,
        },
      });

    }

  } catch (erro) {

    console.error("[vistoria-automatica] Falha ao cancelar vistoria de entrega:", erro.message);

  }

};

module.exports = {
  kitnetAindaOcupada,
  inquilinoTemOutroContratoAtivo,
  gerarVistoriaDeEntrega,
  cancelarVistoriaDeEntrega,
};
