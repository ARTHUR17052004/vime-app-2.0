const prisma = require('../config/prisma');
const logService = require('./logService');

/*
  Fila de disjuntores Tuya já linkados na nuvem mas ainda sem kitnet --
  pedido do usuário em 29/12/2026 (comprou/linkou 6 de uma vez, mas o
  eletricista instala um por vez, em dias diferentes). Ver comentário
  do model DisjuntorPendente no schema.prisma.
*/

async function listar() {
  return prisma.disjuntorPendente.findMany({ orderBy: { criadoEm: 'asc' } });
}

async function cadastrar(dados, autor = null) {

  const deviceId = (dados.deviceId || '').trim();
  const apelido = (dados.apelido || '').trim();

  if (!deviceId || !apelido) {
    const erro = new Error('Informe o Device ID e um apelido pro disjuntor.');
    erro.status = 400;
    throw erro;
  }

  const jaExiste = await prisma.disjuntorPendente.findUnique({ where: { deviceId } });
  if (jaExiste) {
    const erro = new Error('Esse Device ID já está cadastrado na fila de instalação.');
    erro.status = 400;
    throw erro;
  }

  const resultado = await prisma.disjuntorPendente.create({ data: { deviceId, apelido } });

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || 'Sistema',
    modulo: 'DISJUNTORES',
    acao: 'CRIAR',
    descricao: `Disjuntor "${apelido}" (${deviceId}) adicionado à fila de instalação por ${autor?.nome || 'Sistema'}.`,
  });

  return resultado;

}

// Chamado tanto quando o disjuntor foi de fato instalado numa kitnet
// (a tela já salvou o deviceId em Kitnet.disjuntorDeviceId antes de
// chamar isso) quanto quando foi cadastrado errado -- os dois casos só
// tiram o registro da fila, a diferença fica só na mensagem do log.
async function remover(id, autor = null, motivo = 'removido') {

  const atual = await prisma.disjuntorPendente.findUnique({ where: { id } });
  if (!atual) {
    const erro = new Error('Disjuntor não encontrado na fila.');
    erro.status = 404;
    throw erro;
  }

  await prisma.disjuntorPendente.delete({ where: { id } });

  const descricao = motivo === 'instalado'
    ? `Disjuntor "${atual.apelido}" (${atual.deviceId}) instalado numa kitnet e removido da fila por ${autor?.nome || 'Sistema'}.`
    : `Disjuntor "${atual.apelido}" (${atual.deviceId}) removido da fila por ${autor?.nome || 'Sistema'}.`;

  await logService.registrar({
    usuarioId: autor?.id || null,
    usuarioNome: autor?.nome || 'Sistema',
    modulo: 'DISJUNTORES',
    acao: motivo === 'instalado' ? 'ATUALIZAR' : 'EXCLUIR',
    descricao,
  });

  return atual;

}

module.exports = { listar, cadastrar, remover };
