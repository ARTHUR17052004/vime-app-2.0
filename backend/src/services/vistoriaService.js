const prisma = require('../config/prisma');
const { paraDataOuNull } = require('../utils/data');

const logService = require('./logService');
const auditoriaService = require('./auditoriaService');
const campoObrigatorioService = require('./campoObrigatorioService');
const { filtroVistoria } = require('../utils/escopoLocador');
const notificacaoService = require('./notificacaoService');
const { diffCampos } = require('../utils/diffCampos');

const CAMPOS_VISTORIA = {
  titulo: 'título',
  categoria: 'categoria',
  criticidade: 'criticidade',
  status: 'status',
  periodicidade: 'periodicidade',
  dataProxima: { rotulo: 'data próxima', tipo: 'data' },
};

// Um passo da periodicidade (null = "Única", não repete). Mesma lógica
// do frontend (vistorias/page.js) -- precisa existir aqui também pro
// fechamento de ciclo de uma vistoria "Geral" rodar sozinho no backend.
const avancarUmaVez = (data, periodicidade) => {

  const nova = new Date(data);

  switch (periodicidade) {

    case 'Diária': nova.setDate(nova.getDate() + 1); break;
    case 'Semanal': nova.setDate(nova.getDate() + 7); break;
    case 'Quinzenal': nova.setDate(nova.getDate() + 15); break;
    case 'Mensal': nova.setMonth(nova.getMonth() + 1); break;
    case 'Bimestral': nova.setMonth(nova.getMonth() + 2); break;
    case 'Trimestral': nova.setMonth(nova.getMonth() + 3); break;
    case 'Semestral': nova.setMonth(nova.getMonth() + 6); break;
    case 'Anual': nova.setFullYear(nova.getFullYear() + 1); break;
    default: return null;

  }

  return nova;

};

// "Missões" (ver VistoriaMissao/VistoriaProgresso) cobrem TODAS as
// residências ativas do sistema, não só as do locador de quem está
// concluindo -- vistoria "Geral" foi definida assim de propósito (ver
// decisão do usuário).
const residenciasAtivasIds = async () => {
  const residencias = await prisma.unidade.findMany({ where: { status: 'Ativa' }, select: { id: true } });
  return residencias.map((u) => u.id);
};

// Resumo de uma vistoria "Geral" pro card da lista -- cada residência
// tem seu PRÓPRIO relógio (ver VistoriaProgresso). "concluídas" conta
// quem está EM DIA no ciclo atual: já teve vistoria de verdade
// registrada E o próprio prazo dela ainda não venceu de novo.
// Residência nunca tocada não conta (prazo ainda não chegou não é a
// mesma coisa que já ter sido feita), e residência que já foi feita
// mas cujo próximo prazo já passou de novo também não conta -- senão
// o card mostrava "7/7" (todo mundo já foi vistoriado alguma vez)
// junto com o badge ATRASADA (porque alguma dessas 7 está devendo o
// ciclo atual), o que para o usuário parecia contraditório.
const progressoMissoes = (vistoria, idsResidenciasAtivas) => {

  if (vistoria.unidadeId) return null; // não é "Geral", não tem missão

  const agora = new Date();
  const progressoPorUnidade = new Map((vistoria.progressos || []).map((p) => [p.unidadeId, p]));

  const concluidas = idsResidenciasAtivas.filter((unidadeId) => {
    const progresso = progressoPorUnidade.get(unidadeId);
    if (!progresso?.dataUltima) return false;
    return !progresso.dataProxima || progresso.dataProxima > agora;
  }).length;

  return { concluidas, total: idsResidenciasAtivas.length };

};

// De propósito SEM "fotos"/"fotosConclusao"/"checklist" aqui (mídia em
// base64, às vezes dezenas de MB por vistoria) -- esses campos sozinhos
// já deixavam a resposta de /vistorias gigante o bastante pra derrubar
// a conexão ("Server has closed the connection" na lista inteira,
// reportado em 18/11/2026). Mesmo bug já corrigido em Kitnets, e mesmo
// motivo documentado em listarMissoesRealizadas logo abaixo. Quem abre
// o card pra ver as fotos da conclusão busca pelo detalhe (buscarPorId
// / GET /vistorias/:id), uma vistoria de cada vez -- ver VistoriaCard.jsx.
const listar = async (usuario) => {

  const [vistorias, idsResidenciasAtivas] = await Promise.all([
    prisma.vistoria.findMany({
      where: filtroVistoria(usuario),
      select: {
        id: true,
        titulo: true,
        descricao: true,
        unidadeId: true,
        kitnetId: true,
        categoria: true,
        criticidade: true,
        periodicidade: true,
        responsavel: true,
        status: true,
        data: true,
        dataUltima: true,
        dataProxima: true,
        dataProximaBase: true,
        concluidaEm: true,
        fixado: true,
        observacoes: true,
        observacoesConclusao: true,
        createdAt: true,
        updatedAt: true,
        cicloAtual: true,
        unidade: { select: { id: true, nome: true } },
        kitnet: { select: { id: true, nome: true, numero: true } },
        progressos: { select: { unidadeId: true, dataUltima: true, dataProxima: true } },
      },
      orderBy: {
        createdAt: 'desc'
      }
    }),
    residenciasAtivasIds(),
  ]);

  return vistorias.map((v) => ({
    ...v,
    progressoMissoes: progressoMissoes(v, idsResidenciasAtivas),
  }));

};

const buscarPorId = async (id) => {

  const [vistoria, idsResidenciasAtivas, missoesFotosCount] = await Promise.all([
    prisma.vistoria.findUnique({
      where: { id },
      include: {
        ocorrencias: true,
        unidade: true,
        kitnet: true,
        progressos: { include: { unidade: true } },
        // SEM "fotos" aqui de propósito (select, não include) -- uma
        // vistoria "Geral" antiga acumula dezenas de missões, cada uma
        // com até 15-25MB de vídeo em base64; incluir isso mesmo só
        // pra descartar depois (ver abaixo) ainda obriga o Postgres a
        // ler tudo isso do disco e mandar pela conexão -- é o que
        // travava essa consulta (>120s, confirmado em 24/11/2026).
        // A contagem de cada missão vem à parte (missoesFotosCount).
        missoes: {
          select: {
            id: true,
            vistoriaId: true,
            unidadeId: true,
            ciclo: true,
            dataRealizacao: true,
            realizadoPor: true,
            observacoes: true,
            createdAt: true,
            unidade: true,
          },
          orderBy: { createdAt: 'desc' },
        },
        // Só existe quando a vistoria nasceu de uma cobrança atrasada
        // (ver verificarAtrasoCorteJob.js) -- é o que dá o contrato/
        // vencimento de verdade pra tela de detalhes mostrar em vez de
        // deixar em branco (Receita.vistoriaCorteId, lado oposto).
        receitaOrigem: {
          include: {
            contrato: { include: { inquilino: true } },
            inquilino: true,
          },
        },
      }
    }),
    residenciasAtivasIds(),
    prisma.$queryRaw`
      SELECT id, COALESCE(jsonb_array_length(fotos), 0)::int AS "fotosCount"
      FROM "VistoriaMissao"
      WHERE "vistoriaId" = ${id}
    `,
  ]);

  if (!vistoria) return null;

  const contagemPorMissaoId = new Map(missoesFotosCount.map((m) => [m.id, m.fotosCount]));

  // Conteúdo de fotos/fotosConclusao (da vistoria e de cada missão)
  // NUNCA vem aqui -- só a CONTAGEM (ver obterMidiaVistoria/
  // obterMidiaMissao acima pro conteúdo de verdade, uma foto/vídeo de
  // cada vez, sob demanda). Único consumidor disso hoje é a tela de
  // detalhe (vistorias/[id]/page.jsx -- só visualização, nunca edita
  // essas fotos por aqui), e um vídeo de conclusão sozinho passa fácil
  // de 15-25MB em base64 -- embutir tudo (ainda mais somando as
  // missões de uma vistoria "Geral" antiga) travava a conexão e/ou não
  // chegava a carregar no celular (bug relatado em 24/11/2026).
  return {
    ...vistoria,
    fotos: undefined,
    fotosConclusao: undefined,
    fotosCount: Array.isArray(vistoria.fotos) ? vistoria.fotos.length : 0,
    fotosConclusaoCount: Array.isArray(vistoria.fotosConclusao) ? vistoria.fotosConclusao.length : 0,
    missoes: (vistoria.missoes || []).map((m) => ({
      ...m,
      fotosCount: contagemPorMissaoId.get(m.id) || 0,
    })),
    progressoMissoes: progressoMissoes(vistoria, idsResidenciasAtivas),
  };

};

const converterDatas = (dados) => {

  if (dados.data !== undefined) dados.data = paraDataOuNull(dados.data);
  if (dados.dataUltima !== undefined) dados.dataUltima = paraDataOuNull(dados.dataUltima);
  if (dados.concluidaEm !== undefined) dados.concluidaEm = paraDataOuNull(dados.concluidaEm);

  if (dados.dataProxima !== undefined) {
    dados.dataProxima = paraDataOuNull(dados.dataProxima);
    // "Próxima Execução" editada à mão vira a nova âncora pras
    // residências de uma vistoria "Geral" que ainda não têm relógio
    // próprio (ver VistoriaProgresso/dataProximaBase) -- concluirMissoes
    // nunca passa por aqui, só essa edição manual do usuário.
    dados.dataProximaBase = dados.dataProxima;
  }

  delete dados.id;
  delete dados.createdAt;
  delete dados.updatedAt;
  delete dados.historico;
  delete dados.ocorrencias;
  delete dados.unidade;
  delete dados.kitnet;

  return dados;

};

// Remove os campos de mídia pesada (base64) antes de guardar no log de
// auditoria -- sem isso, cada CRIAR/ATUALIZAR/EXCLUIR de uma vistoria
// grava o blob inteiro de fotos/fotosConclusao em Auditoria.valorAnterior/
// valorNovo (já vimos linhas de até 36MB). Como GET /auditoria não pagina
// nem filtra campos, isso faz a consulta inteira travar com "Failed to
// convert rust String into napi string" -- quebrando qualquer tela que
// chame a auditoria (ex.: Mapa da Cobrança no Financeiro). Bug real
// encontrado em 25/11/2026 via relato da usuária Mariana ("financeiro
// dando erro"). fotosCount/fotosConclusaoCount (ver buscarPorId) já
// bastam pra saber quantas mídias existiam em cada snapshot.
function semMidia(vistoria) {
  if (!vistoria) return vistoria;
  const { fotos, fotosConclusao, ...resto } = vistoria;
  return resto;
}

const criar = async (dados, autor) => {

  dados = converterDatas(dados);

  // kitnetId null de propósito = "Geral" (residência inteira, ou --
  // se unidadeId também for null -- o sistema inteiro) -- escolha
  // válida mesmo com esses campos marcados obrigatórios em Campos
  // Obrigatórios.
  const ignorar = [
    ...(dados.kitnetId === null ? ['kitnetId'] : []),
    ...(dados.unidadeId === null ? ['unidadeId'] : []),
  ];

  await campoObrigatorioService.validar('vistoria', dados, { ignorar });

  const vistoria = await prisma.vistoria.create({
    data: dados
  });

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "VISTORIAS",
    registroId: vistoria.id,
    acao: "CRIAR",
    valorAnterior: null,
    valorNovo: semMidia(vistoria)
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "VISTORIAS",
    acao: "CRIAR",
    descricao: `Vistoria "${vistoria.titulo}" criada por ${autor?.nome || "Sistema"}.`
  });

  // Aviso na hora (sino, som e popup no celular) -- o locador é descoberto
  // pelo link. Nunca pode impedir a vistoria de ser criada.
  try {
    await notificacaoService.criar({
      origem: 'SISTEMA',
      titulo: 'Nova vistoria',
      mensagem: await notificacaoService.renderizarMensagem(
        'VISTORIA_NOVA',
        { titulo: vistoria.titulo },
        `🔍 Nova vistoria na área: "${vistoria.titulo}". Bora conferir quando der!`
      ),
      link: `/vistorias/${vistoria.id}`
    });
  } catch (erro) {
    console.error('[notificacao] Falha ao avisar vistoria nova:', erro.message);
  }

  return vistoria;

};

const atualizar = async (id, dados, autor) => {

  dados = converterDatas(dados);

  const anterior = await prisma.vistoria.findUnique({
    where: { id }
  });

  // Atualização parcial (ex.: só muda o status ao concluir) não pode
  // reprovar por "falta" um campo que já está preenchido desde a
  // criação -- valida o resultado final (anterior + alterações), não só
  // o pedaço que veio nesta chamada. kitnetId/unidadeId null de
  // propósito = "Geral".
  const mesclado = { ...anterior, ...dados };
  const ignorar = [
    ...(mesclado.kitnetId === null ? ['kitnetId'] : []),
    ...(mesclado.unidadeId === null ? ['unidadeId'] : []),
  ];

  await campoObrigatorioService.validar('vistoria', mesclado, { ignorar });

  const vistoria = await prisma.vistoria.update({
    where: { id },
    data: dados
  });

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "VISTORIAS",
    registroId: vistoria.id,
    acao: "ATUALIZAR",
    valorAnterior: semMidia(anterior),
    valorNovo: semMidia(vistoria)
  });

  const alteracoes = diffCampos(anterior, vistoria, CAMPOS_VISTORIA);

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "VISTORIAS",
    acao: "ATUALIZAR",
    descricao: `Vistoria "${vistoria.titulo}" atualizada por ${autor?.nome || "Sistema"}${alteracoes ? `: ${alteracoes}` : ""}.`
  });

  // Cancelar (manual, ou automático -- ver corteVistoriaService, que
  // cancela sozinho quando a cobrança que gerou o corte deixa de estar
  // em risco) não apagava as notificações já mandadas sobre essa
  // vistoria ("pendente", "atrasada"...) -- ficavam pra sempre no sino,
  // apontando pra algo que não vale mais, só confundindo quem via
  // depois (bug relatado em 16/11/2026). Só limpa na TRANSIÇÃO pra
  // CANCELADA, não toda vez que uma já cancelada for tocada de novo.
  if (dados.status === "CANCELADA" && anterior.status !== "CANCELADA") {

    try {
      await notificacaoService.removerPorLink(`/vistorias/${id}`);
    } catch (erro) {
      console.error('[notificacao] Falha ao limpar notificações da vistoria cancelada:', erro.message);
    }

  }

  // Vistoria automática de corte de água/energia (categoria "Cobrança",
  // ver corteVistoriaService.js) sendo marcada Realizada -- cada título
  // avança um estágio da escalada combinada com o usuário em
  // 18/11/2026 (renomeada e com prazo ajustado em 26/11/2026, etapa do
  // meio adicionada em 27/11/2026): "REALIZAR CORTE..." começa o
  // relógio de "aguardando fechar a porta"; "FECHAR PORTA COM GRADE"
  // começa o relógio seguinte de "aguardando desocupação"; "FAZER
  // DESOCUPAÇÃO DE IMÓVEL" encerra o contrato e libera a kitnet sozinha
  // (mesmo mecanismo da Quebra de Contrato -- ver
  // contratoService.encerrar), e vira o selo (fixo, sem prazo)
  // "aguardando tratativa" até a inadimplência ser classificada.
  // `dados.concluidaEm`
  // só vem preenchido no fluxo de verdade (VistoriaConcluirModal, que
  // já exige foto/vídeo + motivo pra categoria "Cobrança") -- uma
  // edição manual qualquer (ex.: trocar o status direto no formulário
  // de editar) não passa por aqui, de propósito: encerrar contrato e
  // liberar kitnet sozinho é grave demais pra disparar sem a
  // comprovação de verdade.
  if (
    dados.status === "REALIZADA" &&
    anterior.status !== "REALIZADA" &&
    anterior.categoria === "Cobrança" &&
    dados.concluidaEm
  ) {

    // require() aqui dentro (não no topo do arquivo) só pra não criar
    // um ciclo de require: corteVistoriaService já importa este
    // arquivo (vistoriaService).
    const corteVistoriaService = require('./corteVistoriaService');

    try {

      if (anterior.titulo === corteVistoriaService.TITULO_REALIZAR_CORTE) {

        await prisma.receita.updateMany({
          where: { vistoriaCorteId: id, corteRealizadoEm: null },
          data: { corteRealizadoEm: new Date() },
        });

      } else if (anterior.titulo === corteVistoriaService.TITULO_FECHAR_PORTA) {

        await prisma.receita.updateMany({
          where: { vistoriaPortaId: id, portaFechadaEm: null },
          data: { portaFechadaEm: new Date() },
        });

      } else if (anterior.titulo === corteVistoriaService.TITULO_FAZER_DESOCUPACAO) {

        if (anterior.kitnetId) {

          const contratoAtivo = await prisma.contrato.findFirst({
            where: { kitnetId: anterior.kitnetId, status: 'ATIVO' },
            select: { id: true },
          });

          if (contratoAtivo) {

            const contratoService = require('./contratoService');

            await contratoService.encerrar(contratoAtivo.id, autor, {
              motivoEncerramento: 'INADIMPLENCIA',
              observacaoEncerramento: `Encerrado automaticamente -- imóvel desocupado após a vistoria "${anterior.titulo}" (corte de água/energia sem quitação em 48h).`,
            });

          }

        }

        await prisma.receita.updateMany({
          where: { vistoriaEsvaziarId: id, kitnetEsvaziadaEm: null },
          data: { kitnetEsvaziadaEm: new Date() },
        });

      }

    } catch (erro) {
      console.error('[corteVistoria] Falha ao avançar a escalada de corte de água/energia:', erro.message);
    }

  }

  return vistoria;

};

const remover = async (id, autor) => {

  const vistoria = await prisma.vistoria.findUnique({
    where: { id }
  });

  if (!vistoria) {
    throw new Error("Vistoria não encontrada.");
  }

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "VISTORIAS",
    registroId: vistoria.id,
    acao: "EXCLUIR",
    valorAnterior: semMidia(vistoria),
    valorNovo: null
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "VISTORIAS",
    acao: "EXCLUIR",
    descricao: `Vistoria "${vistoria.titulo}" excluída por ${autor?.nome || "Sistema"}.`
  });

  const removida = await prisma.vistoria.delete({
    where: { id }
  });

  // Sem isso, uma notificação antiga (ex.: "Nova vistoria") continua
  // linkando pra um id que não existe mais -- clicar nela cai em
  // "Vistoria não encontrada" em vez de abrir alguma coisa. Nunca pode
  // impedir a exclusão em si.
  try {
    await notificacaoService.removerPorLink(`/vistorias/${id}`);
  } catch (erro) {
    console.error('[notificacao] Falha ao limpar notificações da vistoria excluída:', erro.message);
  }

  return removida;

};

// Checklist de uma vistoria "Geral" -- uma linha por residência ativa,
// cada uma com o SEU PRÓPRIO relógio (cicloAtual/dataProxima, ver
// VistoriaProgresso): uma não espera a outra pra reprogramar.
// Residência que nunca teve VistoriaProgresso (nunca foi tocada) usa
// dataProximaBase da vistoria como sua data inicial.
const listarMissoes = async (vistoriaId) => {

  const vistoria = await prisma.vistoria.findUnique({ where: { id: vistoriaId } });

  if (!vistoria) {
    throw new Error('Vistoria não encontrada.');
  }

  if (vistoria.unidadeId) {
    throw new Error('Essa vistoria não é "Geral" -- não tem missões por residência.');
  }

  const [residencias, progressos, missoes] = await Promise.all([
    prisma.unidade.findMany({ where: { status: 'Ativa' }, orderBy: { nome: 'asc' } }),
    prisma.vistoriaProgresso.findMany({ where: { vistoriaId } }),
    // SELECT normal (ou findMany sem select) trazia o conteúdo inteiro
    // de "fotos" -- base64 de foto/vídeo que pode passar fácil de
    // alguns MB por registro, e com várias missões concluídas isso
    // estourava o limite do bridge Rust/napi do Prisma na hora de
    // devolver o resultado: "Failed to convert rust `String` into napi
    // `string`" (bug relatado pelo usuário Edson em 02/12/2026,
    // travando a conclusão de QUALQUER vistoria "Geral" com histórico
    // de fotos). Mesmo motivo/mesma correção de listarMissoesRealizadas
    // logo abaixo -- aqui também não tem uso nenhum do conteúdo de
    // fotos (só realizadoPor/observacoes), então nem precisa da
    // contagem, só não seleciona a coluna.
    prisma.vistoriaMissao.findMany({
      where: { vistoriaId },
      orderBy: { ciclo: 'desc' },
      select: {
        id: true,
        unidadeId: true,
        ciclo: true,
        dataRealizacao: true,
        realizadoPor: true,
        observacoes: true,
      },
    }),
  ]);

  const progressoPorUnidade = new Map(progressos.map((p) => [p.unidadeId, p]));

  const ultimaMissaoPorUnidade = new Map();
  for (const missao of missoes) {
    if (!ultimaMissaoPorUnidade.has(missao.unidadeId)) {
      ultimaMissaoPorUnidade.set(missao.unidadeId, missao);
    }
  }

  const seed = vistoria.dataProximaBase || vistoria.dataProxima;
  const agora = new Date();

  return {
    vistoriaId,
    residencias: residencias.map((u) => {

      const progresso = progressoPorUnidade.get(u.id);
      const ultimaMissao = ultimaMissaoPorUnidade.get(u.id);
      const dataProxima = progresso ? progresso.dataProxima : seed;

      return {
        unidadeId: u.id,
        unidadeNome: u.nome,
        cicloAtual: progresso?.cicloAtual || 1,
        dataUltima: progresso?.dataUltima || null,
        dataProxima,
        nuncaVistoriada: !progresso?.dataUltima,
        atrasada: !!dataProxima && dataProxima <= agora,
        realizadoPor: ultimaMissao?.realizadoPor || null,
        observacoes: ultimaMissao?.observacoes || null,
      };

    }),
  };

};

// Bate o check de uma ou mais residências -- cada uma reprograma SÓ O
// PRÓPRIO relógio na hora (VistoriaProgresso), sem esperar as outras:
// VIME I concluída hoje e VIME II concluída amanhã saem com próximas
// datas diferentes, cada uma contada a partir do que já estava
// programado PRA ELA.
const concluirMissoes = async (vistoriaId, { unidadeIds, dataRealizacao, fotos, realizadoPor, observacoes }, autor) => {

  if (!Array.isArray(unidadeIds) || unidadeIds.length === 0) {
    throw new Error('Selecione ao menos uma residência.');
  }

  const vistoria = await prisma.vistoria.findUnique({ where: { id: vistoriaId } });

  if (!vistoria) {
    throw new Error('Vistoria não encontrada.');
  }

  if (vistoria.unidadeId) {
    throw new Error('Essa vistoria não é "Geral" -- não tem missões por residência.');
  }

  const dataEscolhida = dataRealizacao ? new Date(dataRealizacao) : new Date();
  const agora = new Date();
  const seed = vistoria.dataProximaBase || vistoria.dataProxima;

  const progressosExistentes = await prisma.vistoriaProgresso.findMany({
    where: { vistoriaId, unidadeId: { in: unidadeIds } },
  });
  const progressoPorUnidade = new Map(progressosExistentes.map((p) => [p.unidadeId, p]));

  const progressosAtualizados = [];

  for (const unidadeId of unidadeIds) {

    const progresso = progressoPorUnidade.get(unidadeId);
    const cicloDaResidencia = progresso?.cicloAtual || 1;

    await prisma.vistoriaMissao.upsert({
      where: {
        vistoriaId_unidadeId_ciclo: { vistoriaId, unidadeId, ciclo: cicloDaResidencia },
      },
      create: {
        vistoriaId,
        unidadeId,
        ciclo: cicloDaResidencia,
        dataRealizacao: dataEscolhida,
        realizadoPor: realizadoPor || null,
        fotos: fotos || null,
        observacoes: observacoes || null,
      },
      update: {
        dataRealizacao: dataEscolhida,
        realizadoPor: realizadoPor || null,
        fotos: fotos || null,
        observacoes: observacoes || null,
      },
    });

    // Avança a partir da data que JÁ estava programada PRA ESSA
    // residência (não da data de hoje, nem da de outra residência),
    // com salto de ciclos se concluiu bem atrasada, pra não perder o
    // dia fixo da recorrência.
    const baseAncora = new Date(progresso?.dataProxima || seed || dataEscolhida);
    let proximaData = avancarUmaVez(baseAncora, vistoria.periodicidade);
    const recorrente = proximaData !== null;

    if (recorrente) {
      while (proximaData <= agora) {
        proximaData = avancarUmaVez(proximaData, vistoria.periodicidade);
      }
    }

    const progressoAtualizado = await prisma.vistoriaProgresso.upsert({
      where: {
        vistoriaId_unidadeId: { vistoriaId, unidadeId },
      },
      create: {
        vistoriaId,
        unidadeId,
        cicloAtual: cicloDaResidencia + 1,
        dataUltima: dataEscolhida,
        dataProxima: recorrente ? proximaData : null,
      },
      update: {
        cicloAtual: cicloDaResidencia + 1,
        dataUltima: dataEscolhida,
        dataProxima: recorrente ? proximaData : null,
      },
    });

    progressosAtualizados.push(progressoAtualizado);

  }

  // O card da vistoria mostra um resumo geral -- "Próxima Execução"
  // vira a data mais próxima entre TODAS as residências ativas (o que
  // tiver vencendo primeiro), "Última Execução" a mais recente feita.
  // Residência ainda sem VistoriaProgresso (nunca tocada) entra na
  // conta com o seed.
  const [residenciasAtivas, todosProgressos] = await Promise.all([
    prisma.unidade.findMany({ where: { status: 'Ativa' }, select: { id: true } }),
    prisma.vistoriaProgresso.findMany({ where: { vistoriaId } }),
  ]);

  const progressoPorUnidadeFinal = new Map(todosProgressos.map((p) => [p.unidadeId, p]));

  let proximaAgregada = null;
  let ultimaAgregada = null;
  let algumaRecorrente = false;

  for (const u of residenciasAtivas) {

    const p = progressoPorUnidadeFinal.get(u.id);
    const dataProximaDaResidencia = p ? p.dataProxima : seed;

    if (dataProximaDaResidencia) {
      algumaRecorrente = true;
      if (!proximaAgregada || dataProximaDaResidencia < proximaAgregada) {
        proximaAgregada = dataProximaDaResidencia;
      }
    }

    if (p?.dataUltima && (!ultimaAgregada || p.dataUltima > ultimaAgregada)) {
      ultimaAgregada = p.dataUltima;
    }

  }

  const vistoriaAtualizada = await prisma.vistoria.update({
    where: { id: vistoriaId },
    data: {
      status: algumaRecorrente ? 'PROGRAMADA' : 'REALIZADA',
      dataUltima: ultimaAgregada,
      dataProxima: proximaAgregada,
      concluidaEm: new Date(),
    },
  });

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "VISTORIAS",
    registroId: vistoria.id,
    acao: "ATUALIZAR",
    valorAnterior: semMidia(vistoria),
    valorNovo: semMidia(vistoriaAtualizada)
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "VISTORIAS",
    acao: "ATUALIZAR",
    descricao: `Vistoria "${vistoria.titulo}": ${unidadeIds.length} residência(s) concluída(s) por ${autor?.nome || "Sistema"}, cada uma com sua própria próxima data.`
  });

  return {
    progresso: progressosAtualizados,
    vistoria: vistoriaAtualizada,
  };

};

// Desfaz o último "Realizar" de uma vistoria normal (não "Geral") --
// ex.: marcou como realizada a kitnet errada. Restaura status, datas,
// fotos e observações de antes dessa conclusão, lendo o snapshot que
// a própria auditoria (ver atualizar()) já guarda de toda alteração.
// Para vistoria "Geral" é a missão específica que se desfaz (ver
// removerMissao), não a vistoria inteira.
const cancelarRealizacao = async (vistoriaId, autor) => {

  const vistoria = await prisma.vistoria.findUnique({ where: { id: vistoriaId } });

  if (!vistoria) {
    throw new Error('Vistoria não encontrada.');
  }

  if (!vistoria.unidadeId) {
    throw new Error('Essa é uma vistoria "Geral" -- exclua a missão da residência errada em vez de cancelar a vistoria inteira.');
  }

  if (!vistoria.concluidaEm) {
    throw new Error('Essa vistoria ainda não foi realizada.');
  }

  const ultimaAuditoria = await prisma.auditoria.findFirst({
    where: { modulo: 'VISTORIAS', registroId: vistoriaId, acao: 'ATUALIZAR' },
    orderBy: { createdAt: 'desc' },
  });

  const anterior = ultimaAuditoria?.valorAnterior;

  // Só desfaz se o último ATUALIZAR registrado for mesmo o "Realizar"
  // que estamos tentando cancelar (concluidaEm bate com o atual) --
  // evita desfazer por engano uma edição qualquer feita depois dele.
  const foiEssaConclusao =
    anterior &&
    ultimaAuditoria.valorNovo?.concluidaEm &&
    new Date(ultimaAuditoria.valorNovo.concluidaEm).getTime() === new Date(vistoria.concluidaEm).getTime();

  if (!foiEssaConclusao) {
    throw new Error('Não foi possível identificar a conclusão a desfazer -- pode já ter sido editada depois de concluída.');
  }

  const revertida = await prisma.vistoria.update({
    where: { id: vistoriaId },
    data: {
      status: anterior.status,
      dataUltima: anterior.dataUltima ? new Date(anterior.dataUltima) : null,
      dataProxima: anterior.dataProxima ? new Date(anterior.dataProxima) : null,
      concluidaEm: anterior.concluidaEm ? new Date(anterior.concluidaEm) : null,
      fotosConclusao: anterior.fotosConclusao || null,
      observacoesConclusao: anterior.observacoesConclusao || null,
    },
  });

  await auditoriaService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "VISTORIAS",
    registroId: vistoria.id,
    acao: "ATUALIZAR",
    valorAnterior: semMidia(vistoria),
    valorNovo: semMidia(revertida),
  });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || "Sistema",
    modulo: "VISTORIAS",
    acao: "ATUALIZAR",
    descricao: `Vistoria "${vistoria.titulo}": conclusão desfeita por ${autor?.nome || "Sistema"}.`,
  });

  return revertida;

};

// Histórico de missões concluídas (todas as rodadas, de todas as
// vistorias "Geral") -- base da aba Realizadas.
//
// De propósito SEM o conteúdo de "fotos" aqui: cada mídia é um `data:`
// URL (texto gigante, até dezena de MB cada) e esse histórico só
// cresce com o tempo -- já passou de 25MB só nessa coluna somando
// tudo, e a consulta começou a falhar ("Server has closed the
// connection") assim que acumulou uns dias de vistoria com foto. A
// lista só precisa de QUANTAS fotos tem (pro badge) -- o conteúdo de
// verdade só é buscado quando abre uma missão específica (ver
// buscarMissao), uma de cada vez.
const listarMissoesRealizadas = async () => {

  const linhas = await prisma.$queryRaw`
    SELECT
      vm.id,
      vm."vistoriaId",
      vm."unidadeId",
      vm.ciclo,
      vm."dataRealizacao",
      vm."realizadoPor",
      vm.observacoes,
      COALESCE(jsonb_array_length(vm.fotos), 0)::int AS "fotosCount",
      v.titulo AS "vistoriaTitulo",
      u.nome AS "unidadeNome"
    FROM "VistoriaMissao" vm
    JOIN "Vistoria" v ON v.id = vm."vistoriaId"
    JOIN "Unidade" u ON u.id = vm."unidadeId"
    ORDER BY vm."dataRealizacao" DESC
  `;

  return linhas.map((l) => ({
    id: l.id,
    vistoriaId: l.vistoriaId,
    unidadeId: l.unidadeId,
    ciclo: l.ciclo,
    dataRealizacao: l.dataRealizacao,
    realizadoPor: l.realizadoPor,
    observacoes: l.observacoes,
    fotosCount: l.fotosCount,
    vistoria: { titulo: l.vistoriaTitulo },
    unidade: { nome: l.unidadeNome },
  }));

};

// Mesma ideia de listarMissoesRealizadas logo acima, só que pras
// vistorias REGULARES (não "Geral") já concluídas -- a aba Realizadas
// mostra um badge "X fotos" por linha, e precisava da lista cheia
// (vistoriaService.listar) trazendo fotosConclusao pra isso, que foi
// exatamente o que derrubou a conexão de /vistorias (ver comentário em
// listar() acima). Só a contagem, nunca o conteúdo -- o conteúdo de
// verdade é buscado sob demanda (buscarPorId) quando abre um registro.
const contarFotosConclusao = async () => {

  const linhas = await prisma.$queryRaw`
    SELECT id, COALESCE(jsonb_array_length("fotosConclusao"), 0)::int AS "fotosCount"
    FROM "Vistoria"
    WHERE "unidadeId" IS NOT NULL AND "concluidaEm" IS NOT NULL
  `;

  return linhas;

};

// Uma missão só, com o conteúdo de "fotos" completo -- usado quando
// abre o detalhe/edição de UM registro (ver listarMissoesRealizadas
// acima pro motivo de não vir tudo junto na lista).
const buscarMissao = (missaoId) => {
  return prisma.vistoriaMissao.findUnique({
    where: { id: missaoId },
    include: { unidade: true, vistoria: true },
  });
};

// Corrige uma missão já registrada (data, responsável, observações,
// fotos) -- não mexe em qual residência/ciclo ela representa, só o
// que foi anotado na hora de concluir.
const atualizarMissao = async (missaoId, { dataRealizacao, realizadoPor, observacoes, fotos }) => {

  const dados = {};

  if (dataRealizacao !== undefined) dados.dataRealizacao = new Date(dataRealizacao);
  if (realizadoPor !== undefined) dados.realizadoPor = realizadoPor || null;
  if (observacoes !== undefined) dados.observacoes = observacoes || null;
  if (fotos !== undefined) dados.fotos = fotos || null;

  return prisma.vistoriaMissao.update({
    where: { id: missaoId },
    data: dados,
    include: { unidade: true, vistoria: true },
  });

};

// Desfaz o registro de uma missão (ex.: marcou a residência errada).
// Cada conclusão já reprograma na hora o relógio DAQUELA residência
// (ver concluirMissoes) -- se o registro apagado era o mais recente
// dela, o relógio (VistoriaProgresso) volta pro que sobrar do
// histórico, ou zera se não sobrar nada. Não mexe no resumo
// (status/dataProxima) da vistoria em si -- esse só se reajusta sozinho
// na próxima conclusão.
const removerMissao = async (missaoId) => {

  const missao = await prisma.vistoriaMissao.findUnique({ where: { id: missaoId } });

  if (!missao) {
    throw new Error('Registro não encontrado.');
  }

  await prisma.vistoriaMissao.delete({ where: { id: missaoId } });

  const restantes = await prisma.vistoriaMissao.findMany({
    where: { vistoriaId: missao.vistoriaId, unidadeId: missao.unidadeId },
    orderBy: { ciclo: 'desc' },
    take: 1,
  });

  if (restantes.length > 0) {

    const ultima = restantes[0];
    const vistoria = await prisma.vistoria.findUnique({ where: { id: missao.vistoriaId } });

    await prisma.vistoriaProgresso.upsert({
      where: { vistoriaId_unidadeId: { vistoriaId: missao.vistoriaId, unidadeId: missao.unidadeId } },
      create: {
        vistoriaId: missao.vistoriaId,
        unidadeId: missao.unidadeId,
        cicloAtual: ultima.ciclo + 1,
        dataUltima: ultima.dataRealizacao,
        dataProxima: vistoria ? avancarUmaVez(new Date(ultima.dataRealizacao), vistoria.periodicidade) : null,
      },
      update: {
        cicloAtual: ultima.ciclo + 1,
        dataUltima: ultima.dataRealizacao,
        dataProxima: vistoria ? avancarUmaVez(new Date(ultima.dataRealizacao), vistoria.periodicidade) : null,
      },
    });

  } else {

    await prisma.vistoriaProgresso.deleteMany({
      where: { vistoriaId: missao.vistoriaId, unidadeId: missao.unidadeId },
    });

  }

  return missao;

};

// Converte um item de fotos/fotosConclusao (sempre "data:<mime>;base64,<...>"
// -- ver arquivoMidia.js no frontend) em mime + Buffer puro, pra servir
// como arquivo de verdade (ver obterMidiaVistoria/obterMidiaMissao
// abaixo) em vez de embutir tudo no JSON da vistoria/missão inteira.
function parseMidiaDataUrl(dataUrl) {
  const match = /^data:([^;]+);base64,([\s\S]+)$/.exec(dataUrl || '');
  if (!match) return null;
  return { mime: match[1], buffer: Buffer.from(match[2], 'base64') };
}

// Mídia de uma vistoria REGULAR (fotos/fotosConclusao), uma de cada vez
// -- é o que a TELA DE VISUALIZAÇÃO usa agora (ver DetalheModal em
// VistoriaRealizadasTable.jsx, VistoriaCard.jsx, vistorias/[id]/page.jsx),
// em vez de buscar o array inteiro de uma vez. Motivo: um vídeo de
// conclusão sozinho já passa fácil de 15-25MB em base64 -- buscar tudo
// junto (como buscarPorId faz, ainda usado pra EDITAR) trava a conexão
// e/ou não chega a carregar no celular (bug relatado em 24/11/2026:
// "Carregando fotos..." nunca terminava, ou a seção nem aparecia).
const obterMidiaVistoria = async (id, campo, indice) => {

  if (!['fotos', 'fotosConclusao'].includes(campo)) return null;

  const vistoria = await prisma.vistoria.findUnique({
    where: { id },
    select: { [campo]: true },
  });

  const lista = vistoria?.[campo];
  if (!Array.isArray(lista) || !lista[indice]) return null;

  return parseMidiaDataUrl(lista[indice]);

};

// Mesma ideia de obterMidiaVistoria acima, só que pra uma missão
// (vistoria "Geral").
const obterMidiaMissao = async (missaoId, indice) => {

  const missao = await prisma.vistoriaMissao.findUnique({
    where: { id: missaoId },
    select: { fotos: true },
  });

  const lista = missao?.fotos;
  if (!Array.isArray(lista) || !lista[indice]) return null;

  return parseMidiaDataUrl(lista[indice]);

};

module.exports = {
  listar,
  buscarPorId,
  criar,
  atualizar,
  remover,
  listarMissoes,
  concluirMissoes,
  cancelarRealizacao,
  listarMissoesRealizadas,
  contarFotosConclusao,
  buscarMissao,
  atualizarMissao,
  removerMissao,
  obterMidiaVistoria,
  obterMidiaMissao,
};