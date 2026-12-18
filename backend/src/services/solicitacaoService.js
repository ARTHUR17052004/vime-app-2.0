const prisma = require('../config/prisma');

const { paraChave: normalizarTelefoneChave } = require('../utils/telefoneWhatsapp');
const logService = require('./logService');
const auditoriaService = require('./auditoriaService');
const notificacaoService = require('./notificacaoService');
const whatsappAutomacaoService = require('./whatsappAutomacaoService');
const { filtroSolicitacao } = require('../utils/escopoLocador');
const campoObrigatorioService = require('./campoObrigatorioService');
const { diffCampos } = require('../utils/diffCampos');
const { emitirAtualizacao } = require('../socket');

const FRONTEND_URL = process.env.FRONTEND_URL || 'https://vimesistema.online';

// Aprovador fixo de solicitações -- só usado quando a solicitação NÃO
// tem locador (criada por quem vê o sistema inteiro, sem escolher um
// "locador de trabalho" no seletor do topo). Fallback antigo, só pra
// quem nunca escolheu um aprovador na tela de Solicitações (ver
// Configuracao.aprovadorSolicitacaoId abaixo) -- É um e-mail (não o
// telefone cru) de propósito -- se ele trocar de celular, só precisa
// atualizar o telefone no cadastro dele (Configurações > Usuários) que
// isso aqui continua funcionando sozinho.
const EMAIL_APROVADOR_SOLICITACAO = 'arthurbezerra1705@gmail.com';

// Pedido do usuário em 17/12/2026: escolher QUEM recebe esse aviso
// direto na tela de Solicitações (botão "Configurar aprovação"), em
// vez de depender de trocar e-mail no código. Configuracao é singleton
// -- sempre a primeira linha. Sem ninguém escolhido ainda, cai no
// e-mail fixo de sempre.
const obterAprovador = async () => {

  const configuracao = await prisma.configuracao.findFirst({
    orderBy: { id: 'asc' },
  });

  if (configuracao?.aprovadorSolicitacaoId) {

    const escolhido = await prisma.usuario.findUnique({
      where: { id: configuracao.aprovadorSolicitacaoId },
    });

    if (escolhido) return escolhido;

  }

  return prisma.usuario.findUnique({
    where: { email: EMAIL_APROVADOR_SOLICITACAO },
  });

};

// Usuários que podem ser escolhidos como aprovador fixo (tela de
// Solicitações > Configurar aprovação) -- precisa de telefone
// cadastrado, senão a mensagem de WhatsApp nunca sairia.
const listarCandidatosAprovador = () => prisma.usuario.findMany({
  where: { ativo: true, telefone: { not: null } },
  select: { id: true, nome: true, telefone: true, email: true },
  orderBy: { nome: 'asc' },
});

const obterConfigAprovador = async () => {

  const [configuracao, candidatos] = await Promise.all([
    prisma.configuracao.findFirst({
      orderBy: { id: 'asc' },
      include: { aprovadorSolicitacao: true },
    }),
    listarCandidatosAprovador(),
  ]);

  return {
    aprovadorId: configuracao?.aprovadorSolicitacaoId || null,
    aprovadorNome: configuracao?.aprovadorSolicitacao?.nome || null,
    candidatos,
  };

};

const definirAprovador = async (usuarioId, autor) => {

  const configuracao = await prisma.configuracao.findFirst({
    orderBy: { id: 'asc' },
  });

  if (!configuracao) {
    throw new Error('Configuração do sistema não encontrada.');
  }

  const atualizado = await prisma.configuracao.update({
    where: { id: configuracao.id },
    data: { aprovadorSolicitacaoId: usuarioId || null },
    include: { aprovadorSolicitacao: true },
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || 'Sistema',
    modulo: 'SOLICITACOES',
    acao: 'CONFIGURAR',
    descricao: atualizado.aprovadorSolicitacao
      ? `Aprovador de solicitações por WhatsApp definido como "${atualizado.aprovadorSolicitacao.nome}" por ${autor?.nome || 'Sistema'}.`
      : `Aprovador de solicitações por WhatsApp removido por ${autor?.nome || 'Sistema'} (volta pro padrão).`,
  });

  return {
    aprovadorId: atualizado.aprovadorSolicitacaoId,
    aprovadorNome: atualizado.aprovadorSolicitacao?.nome || null,
  };

};

// Pedido do usuário em 10/12/2026: solicitação de um locador específico
// (ver authMiddleware.js -- "locador de trabalho" no seletor do topo,
// ou usuário já com locador fixo no cadastro) passa a ser aprovada por
// quem é DAQUELE locador, não mais só pelo aprovador fixo -- qualquer
// usuário ativo com locadorId igual e a permissão "solicitacoes.aprovar"
// (mesma permissão que já trava o botão Aprovar/Rejeitar no app, ver
// solicitacaoRoutes.js). Sem locador -- continua caindo no aprovador
// fixo de sempre.
const encontrarAprovadores = async (locadorId) => {

  if (!locadorId) {
    const aprovador = await obterAprovador();
    return aprovador ? [aprovador] : [];
  }

  const usuarios = await prisma.usuario.findMany({
    where: { locadorId, ativo: true },
    include: { perfil: true },
  });

  return usuarios.filter((u) => (u.perfil?.permissoes || []).includes('solicitacoes.aprovar'));

};

// Resolve QUAL usuário mandou "SIM"/"NÃO" pelo WhatsApp (ver
// whatsappService.webhook) -- antes só reconhecia o aprovador fixo
// global; agora reconhece qualquer aprovador de qualquer locador (todo
// usuário ativo com telefone cadastrado e a permissão
// "solicitacoes.aprovar", igual encontrarAprovadores acima, só que
// buscando pelo telefone em vez de pelo locador). Pedido do usuário em
// 14/12/2026.
const encontrarAprovadorPorTelefone = async (numeroChave) => {

  if (!numeroChave) return null;

  const aprovadorFixo = await obterAprovador();

  const candidatos = await prisma.usuario.findMany({
    where: { ativo: true, telefone: { not: null } },
    include: { perfil: true },
  });

  return candidatos.find((u) => {

    if (normalizarTelefoneChave(u.telefone) !== numeroChave) return false;

    if (aprovadorFixo && u.id === aprovadorFixo.id) return true;

    return (u.perfil?.permissoes || []).includes('solicitacoes.aprovar');

  }) || null;

};

// "Número do Pedido" sequencial (00001, 00002, ...) -- substitui o
// "SOL-" + timestamp aleatório de antes (pedido do usuário em
// 18/12/2026, "melhora a gestão das solicitações"). Guarda o próximo
// valor em Configuracao (singleton) e incrementa atomicamente num
// único UPDATE, pra nunca repetir número mesmo com duas solicitações
// criadas ao mesmo tempo.
const gerarProximoNumeroSolicitacao = async () => {

  const configuracao = await prisma.configuracao.findFirst({ orderBy: { id: 'asc' } });

  const atualizado = await prisma.configuracao.update({
    where: { id: configuracao.id },
    data: { proximoNumeroSolicitacao: { increment: 1 } },
  });

  return String(atualizado.proximoNumeroSolicitacao - 1).padStart(5, '0');

};

const CAMPOS_SOLICITACAO = {
  titulo: 'título',
  responsavel: 'responsável',
  status: 'status',
  prazo: { rotulo: 'prazo', tipo: 'data' },
  categoria: 'categoria',
  fornecedor: 'fornecedor',
  condicaoPagamento: 'condição de pagamento',
  valor: 'valor',
  centroCustoId: 'centro de custo',
};

// `itensMidia` nunca vem junto aqui -- mesmo motivo de Vistoria.fotos
// (ver comentário no schema.prisma): um vídeo de conclusão sozinho já
// passa de 15-25MB em base64, e isso trava a lista/detalhe inteiros.
// Quem quiser REVER a mídia de um item busca uma de cada vez em
// obterMidiaItem (rota .../itens/:index/midia).
const listar = (usuario) => {
  return prisma.solicitacao.findMany({
    where: filtroSolicitacao(usuario),
    include: { unidade: true, kitnet: true, centroCusto: true },
    omit: { itensMidia: true },
    orderBy: {
      createdAt: 'desc'
    }
  });
};

const buscarPorId = (id) => {
  return prisma.solicitacao.findUnique({
    where: { id },
    include: { unidade: true, kitnet: true, centroCusto: true },
    omit: { itensMidia: true },
  });
};

const criar = async (dados, autor) => {

  await campoObrigatorioService.validar('solicitacao', dados);

  dados.data = new Date();

  if (dados.prazo) dados.prazo = new Date(dados.prazo);

  dados.numero = await gerarProximoNumeroSolicitacao();

  delete dados.responsavel;
  delete dados.anexo;

  dados.locadorId = autor?.locadorId || null;
  dados.criadoPorId = autor?.id || null;
  dados.criadoPorNome = autor?.nome || "Sistema";
  dados.criadoPorPerfil = autor?.perfil || null;

  const solicitacao = await prisma.solicitacao.create({
    data: dados
  });

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "SOLICITACOES",
    registroId: solicitacao.id,
    acao: "CRIAR",
    valorAnterior: null,
    valorNovo: solicitacao
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "SOLICITACOES",
    acao: "CRIAR",
    descricao: `Solicitação "${solicitacao.titulo}" (${solicitacao.numero}) criada por ${autor?.nome || "Sistema"}.`
  });

  await notificacaoService.criar({
    origem: "SISTEMA",
    titulo: "Nova solicitação",
    mensagem: await notificacaoService.renderizarMensagem(
      'SOLICITACAO_NOVA',
      { autor: solicitacao.criadoPorNome || "Alguém", titulo: solicitacao.titulo, numero: solicitacao.numero },
      `🛠️ ${solicitacao.criadoPorNome || "Alguém"} abriu a solicitação "${solicitacao.titulo}" (${solicitacao.numero}). Dá uma olhada quando puder!`
    ),
    link: `/solicitacoes/${solicitacao.id}`,
    locadorId: solicitacao.locadorId
  });

  // Toda solicitação nova nasce "AGUARDANDO" aprovação -- manda de
  // uma vez a pergunta pro(s) aprovador(es) daquele locador (ver
  // encontrarAprovadores acima), por WhatsApp (responde SIM ou NÃO,
  // ver whatsappService.webhook -- só funciona de verdade pro
  // aprovador fixo global, que é quem o webhook resolve) e por uma
  // notificação amarela/urgente endereçada a cada um no app. Best-
  // effort: nunca trava a criação se o WhatsApp falhar (sem telefone
  // configurado, Meta fora do ar etc.) -- o botão Aprovar/Rejeitar no
  // app continua funcionando igual. Pedido do usuário em 24/11/2026,
  // roteamento por locador adicionado em 10/12/2026.
  try {

    const aprovadores = await encontrarAprovadores(solicitacao.locadorId);

    for (const aprovador of aprovadores) {

      await notificacaoService.criar({
        usuarioId: aprovador.id,
        origem: "URGENTE",
        titulo: "Solicitação aguardando sua aprovação",
        mensagem: await notificacaoService.renderizarMensagem(
          'SOLICITACAO_APROVACAO',
          { autor: solicitacao.criadoPorNome || "Alguém", titulo: solicitacao.titulo, numero: solicitacao.numero },
          `${solicitacao.criadoPorNome || 'Alguém'} abriu a solicitação "${solicitacao.titulo}" (${solicitacao.numero}) e está esperando sua aprovação.`
        ),
        link: `/solicitacoes/${solicitacao.id}`,
        locadorId: solicitacao.locadorId,
      }).catch((erro) => console.error('[solicitacao] Falha ao notificar aprovador:', erro.message));

      if (aprovador.telefone) {

        // Pedido do usuário em 17/12/2026: mensagem só com título e
        // valor (os dois que ele preenche na hora de criar), sem o
        // texto da descrição -- quem quiser mais detalhe já sabe que
        // precisa abrir o sistema. Pedido do usuário em 18/12/2026:
        // incluir o número do pedido e um link que abre direto a
        // solicitação em questão (não só a lista).
        const linhaValor = solicitacao.valor != null
          ? `\nValor: R$ ${Number(solicitacao.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
          : '';

        await whatsappAutomacaoService.notificarSistemaWhatsapp(
          aprovador,
          'Nova solicitação aguardando aprovação',
          `Numero: ${solicitacao.numero}\nTítulo: ${solicitacao.titulo}${linhaValor}\n\nPara mais informações, olhar no sistema: ${FRONTEND_URL}/solicitacoes/${solicitacao.id}\n\nResponda SIM para aprovar ou NÃO para recusar.`
        ).catch((erro) => console.error('[solicitacao] Falha ao avisar aprovador por WhatsApp:', erro.message));

      }

    }

  } catch (erro) {
    console.error('[solicitacao] Falha ao avisar aprovador por WhatsApp:', erro.message);
  }

  emitirAtualizacao('solicitacao', { id: solicitacao.id });

  return solicitacao;

};

const atualizar = async (id, dados, autor) => {

  // Atualização parcial (ex.: só classificar/responder) não pode
  // reprovar por "faltar" um campo que já está preenchido desde a
  // criação -- valida o resultado final (atual + alterações).
  const atual = await prisma.solicitacao.findUnique({ where: { id } });
  await campoObrigatorioService.validar('solicitacao', { ...atual, ...dados });

  if (dados.data) dados.data = new Date(dados.data);
  if (dados.prazo) dados.prazo = new Date(dados.prazo);

  delete dados.locadorId;
  delete dados.id;
  delete dados.createdAt;
  delete dados.updatedAt;
  delete dados.historico;
  delete dados.mensagens;
  delete dados.criadoPorId;
  delete dados.criadoPorNome;
  delete dados.criadoPorPerfil;
  delete dados.anexo;
  delete dados.numero;

  const anterior = await prisma.solicitacao.findUnique({
    where: { id }
  });

  const solicitacao = await prisma.solicitacao.update({
    where: { id },
    data: dados
  });

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "SOLICITACOES",
    registroId: solicitacao.id,
    acao: "ATUALIZAR",
    valorAnterior: anterior,
    valorNovo: solicitacao
  });

  const alteracoes = diffCampos(anterior, solicitacao, CAMPOS_SOLICITACAO);

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "SOLICITACOES",
    acao: "ATUALIZAR",
    descricao: `Solicitação "${solicitacao.titulo}" (${solicitacao.numero}) atualizada por ${autor?.nome || "Sistema"}${alteracoes ? `: ${alteracoes}` : ""}.`
  });

  emitirAtualizacao('solicitacao', { id });

  return solicitacao;

};

const remover = async (id, autor) => {

  const solicitacao = await prisma.solicitacao.findUnique({
    where: { id }
  });

  if (!solicitacao) {
    throw new Error("Solicitação não encontrada.");
  }

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "SOLICITACOES",
    registroId: solicitacao.id,
    acao: "EXCLUIR",
    valorAnterior: solicitacao,
    valorNovo: null
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "SOLICITACOES",
    acao: "EXCLUIR",
    descricao: `Solicitação "${solicitacao.titulo}" (${solicitacao.numero}) excluída por ${autor?.nome || "Sistema"}.`
  });

  const removida = await prisma.solicitacao.delete({
    where: { id }
  });

  // Sem isso, uma notificação antiga (ex.: "Nova solicitação") continua
  // linkando pra um id que não existe mais -- clicar nela cai em
  // "Solicitação não encontrada" em vez de abrir alguma coisa. Nunca
  // pode impedir a exclusão em si.
  try {
    await notificacaoService.removerPorLink(`/solicitacoes/${id}`);
  } catch (erro) {
    console.error('[notificacao] Falha ao limpar notificações da solicitação excluída:', erro.message);
  }

  emitirAtualizacao('solicitacao', { id });

  return removida;

};

// Aprovar/Rejeitar -- mesma função serve o botão do app (autor = quem
// clicou) e a resposta por WhatsApp (ver responderAprovacaoPorWhatsapp
// logo abaixo). Nunca mexe em `status` quando aprova (ela segue o
// fluxo normal -- SOLICITADA, EM COTAÇÃO etc.); quando rejeita,
// também marca `status: REJEITADA` pra sumir das listas de "em
// aberto" igual qualquer outra rejeição já fazia antes disso existir.
const responderAprovacao = async (id, resposta, autor) => {

  if (!['APROVADA', 'REJEITADA'].includes(resposta)) {
    const erro = new Error('Resposta inválida -- precisa ser APROVADA ou REJEITADA.');
    erro.status = 400;
    throw erro;
  }

  const solicitacao = await prisma.solicitacao.findUnique({ where: { id } });

  if (!solicitacao) {
    const erro = new Error('Solicitação não encontrada.');
    erro.status = 404;
    throw erro;
  }

  if (solicitacao.aprovacaoStatus !== 'AGUARDANDO') {
    const erro = new Error(`Essa solicitação já foi ${solicitacao.aprovacaoStatus === 'APROVADA' ? 'aprovada' : 'rejeitada'} antes.`);
    erro.status = 400;
    throw erro;
  }

  // Pedido do usuário em 15/12/2026: aprovar já "manda pra compra"
  // sozinho (status), sem precisar de um segundo passo manual na tela
  // de Responder -- mesmo padrão que rejeitar já fazia com `status:
  // REJEITADA`.
  const atualizada = await prisma.solicitacao.update({
    where: { id },
    data: {
      aprovacaoStatus: resposta,
      aprovacaoEm: new Date(),
      aprovacaoPor: autor?.nome || 'Sistema',
      ...(resposta === 'REJEITADA' ? { status: 'REJEITADA' } : {}),
      ...(resposta === 'APROVADA' ? { status: 'AGUARDANDO COMPRA' } : {}),
    },
  });

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || 'Sistema',
    modulo: 'SOLICITACOES',
    registroId: solicitacao.id,
    acao: 'ATUALIZAR',
    valorAnterior: solicitacao,
    valorNovo: atualizada,
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || 'Sistema',
    modulo: 'SOLICITACOES',
    acao: 'ATUALIZAR',
    descricao: `Solicitação "${solicitacao.titulo}" (${solicitacao.numero}) ${resposta === 'APROVADA' ? 'aprovada' : 'rejeitada'} por ${autor?.nome || 'Sistema'}.`,
  });

  await notificacaoService.criar({
    origem: 'SISTEMA',
    titulo: resposta === 'APROVADA' ? 'Solicitação aprovada' : 'Solicitação rejeitada',
    mensagem: `${autor?.nome || 'Alguém'} ${resposta === 'APROVADA' ? 'aprovou' : 'rejeitou'} a solicitação "${solicitacao.titulo}" (${solicitacao.numero}).`,
    link: `/solicitacoes/${solicitacao.id}`,
    locadorId: solicitacao.locadorId,
  });

  emitirAtualizacao('solicitacao', { id: solicitacao.id });

  return atualizada;

};

// Chamado pelo webhook do WhatsApp quando um aprovador responde
// "SIM"/"NÃO" (ver whatsappService.webhook + encontrarAprovadorPorTelefone
// acima) -- não dá pra saber QUAL solicitação ele está respondendo só
// pelo texto, então resolve sempre a mais antiga ainda AGUARDANDO
// dentro do que ESSE aprovador pode aprovar (locador dele, ou sem
// locador se for o aprovador fixo global) -- fila FIFO por locador,
// não mais global, já que agora pode ter vários aprovadores de
// locadores diferentes respondendo ao mesmo tempo. A resposta de
// confirmação (mandada de volta por quem chamou essa função) sempre
// ecoa o número/título de qual solicitação foi resolvida, pra nunca
// ficar na dúvida. `null` = não tinha nenhuma aguardando (ex.:
// respondeu de novo depois de já ter resolvido).
const responderAprovacaoPorWhatsapp = async (resposta, aprovador) => {

  // Mesmo problema do filtroSolicitacao (ver escopoLocador.js): o
  // aprovador fixo pode ter um locadorId próprio no cadastro (ex.: HEBERT)
  // e mesmo assim precisa poder responder SIM/NÃO pras solicitações SEM
  // locador que caem pra ele como aprovador fixo -- não só as do locador
  // dele. Bug relatado pelo usuário em 18/12/2026.
  const aprovadorFixo = await obterAprovador();
  const ehAprovadorFixo = Boolean(aprovadorFixo && aprovador?.id === aprovadorFixo.id);

  const condicoesLocador = ehAprovadorFixo && aprovador?.locadorId
    ? [{ locadorId: aprovador.locadorId }, { locadorId: null }]
    : [{ locadorId: aprovador?.locadorId || null }];

  const pendente = await prisma.solicitacao.findFirst({
    where: { aprovacaoStatus: 'AGUARDANDO', OR: condicoesLocador },
    orderBy: { createdAt: 'asc' },
  });

  if (!pendente) return null;

  return responderAprovacao(pendente.id, resposta, aprovador || { id: null, nome: 'WhatsApp (aprovador)' });

};

// Converte "data:<mime>;base64,<...>" (ver arquivoMidia.js no frontend)
// em mime + Buffer puro -- mesma função de vistoriaService.js
// (parseMidiaDataUrl), copiada aqui pra não acoplar os dois módulos só
// por causa disso.
function parseMidiaDataUrl(dataUrl) {
  const match = /^data:([^;]+);base64,([\s\S]+)$/.exec(dataUrl || '');
  if (!match) return null;
  return { mime: match[1], buffer: Buffer.from(match[2], 'base64') };
}

// Pedido do usuário em 18/12/2026: zelador dá baixa PRODUTO POR PRODUTO
// (não a solicitação inteira de uma vez) -- cada item só vira "feito"
// com uma foto ou vídeo tirado NA HORA (câmera ao vivo, nunca galeria --
// ver SolicitacaoItemModal.jsx no frontend, que é quem garante isso).
// Quando o ÚLTIMO item pendente fica concluído, a solicitação inteira
// vira "FINALIZADA" sozinha, sem precisar de um segundo passo manual
// (mesmo espírito do "aprovar já manda pra compra sozinho" em
// responderAprovacao acima).
const concluirItem = async (id, index, dados, autor) => {

  const solicitacao = await prisma.solicitacao.findUnique({ where: { id } });

  if (!solicitacao) {
    const erro = new Error('Solicitação não encontrada.');
    erro.status = 404;
    throw erro;
  }

  const itens = Array.isArray(solicitacao.itens) ? [...solicitacao.itens] : [];
  const item = itens[index];

  if (!item) {
    const erro = new Error('Produto não encontrado nessa solicitação.');
    erro.status = 404;
    throw erro;
  }

  if (!dados?.midiaDados || !['foto', 'video'].includes(dados?.midiaTipo)) {
    const erro = new Error('Precisa de uma foto ou vídeo tirado na hora pra concluir o produto.');
    erro.status = 400;
    throw erro;
  }

  itens[index] = {
    ...item,
    concluido: true,
    concluidoPor: autor?.nome || 'Sistema',
    concluidoEm: new Date().toISOString(),
    midiaTipo: dados.midiaTipo,
  };

  const itensMidia = Array.isArray(solicitacao.itensMidia) ? [...solicitacao.itensMidia] : [];
  itensMidia[index] = dados.midiaDados;

  const todosConcluidos = itens.every((it) => it.concluido === true);

  const atualizada = await prisma.solicitacao.update({
    where: { id },
    data: {
      itens,
      itensMidia,
      ...(todosConcluidos ? { status: 'FINALIZADA' } : {}),
    },
    omit: { itensMidia: true },
  });

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || 'Sistema',
    modulo: 'SOLICITACOES',
    registroId: solicitacao.id,
    acao: 'ATUALIZAR',
    valorAnterior: solicitacao,
    valorNovo: atualizada,
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || 'Sistema',
    modulo: 'SOLICITACOES',
    acao: 'ATUALIZAR',
    descricao: `Produto "${item.produto || item.descricao || ''}" dado como feito na solicitação "${solicitacao.titulo}" (${solicitacao.numero}) por ${autor?.nome || 'Sistema'}${todosConcluidos ? ' -- solicitação finalizada.' : '.'}`,
  });

  if (todosConcluidos) {

    await notificacaoService.criar({
      origem: 'SISTEMA',
      titulo: 'Solicitação finalizada',
      mensagem: `Todos os produtos da solicitação "${solicitacao.titulo}" (${solicitacao.numero}) foram concluídos por ${autor?.nome || 'Sistema'}.`,
      link: `/solicitacoes/${solicitacao.id}`,
      locadorId: solicitacao.locadorId,
    });

  }

  emitirAtualizacao('solicitacao', { id });

  return atualizada;

};

// Mídia (foto/vídeo) de UM produto só, servida como arquivo de verdade
// -- mesma ideia de obterMidiaVistoria em vistoriaService.js (ver
// comentário lá pro motivo de nunca trazer isso junto da solicitação
// inteira).
const obterMidiaItem = async (id, index) => {

  const solicitacao = await prisma.solicitacao.findUnique({
    where: { id },
    select: { itensMidia: true },
  });

  const lista = solicitacao?.itensMidia;
  if (!Array.isArray(lista) || !lista[index]) return null;

  return parseMidiaDataUrl(lista[index]);

};

module.exports = {
  listar,
  buscarPorId,
  criar,
  atualizar,
  remover,
  responderAprovacao,
  responderAprovacaoPorWhatsapp,
  obterAprovador,
  encontrarAprovadorPorTelefone,
  obterConfigAprovador,
  definirAprovador,
  concluirItem,
  obterMidiaItem,
};