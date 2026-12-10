const prisma = require('../config/prisma');
const { filtroReceita } = require('../utils/escopoLocador');

// Mesma ideia de página de configuração que Clicksign/WhatsApp/Asaas já
// têm -- só que aqui ainda não existe contrato/API real com a Serasa
// (pedido do usuário em 03/12/2026): esses 3 campos só guardam quem é
// o provedor/parceiro usado hoje e como acessar o portal dele pra
// negativar manualmente. Fica no mesmo registro singleton de
// Configuracao que Asaas/Clicksign/WhatsApp já usam.
const CAMPOS_CONFIG = ['serasaProvedor', 'serasaPortalUrl', 'serasaObservacoes'];

const obterConfiguracao = async () => {

  const configuracao = await prisma.configuracao.findFirst({ orderBy: { id: 'asc' } });

  return {
    serasaProvedor: configuracao?.serasaProvedor || null,
    serasaPortalUrl: configuracao?.serasaPortalUrl || null,
    serasaObservacoes: configuracao?.serasaObservacoes || null,
  };

};

const atualizarConfiguracao = async (dados) => {

  const dadosLimpos = {};
  for (const campo of CAMPOS_CONFIG) {
    if (dados[campo] !== undefined) dadosLimpos[campo] = dados[campo] || null;
  }

  const configuracao = await prisma.configuracao.findFirst({ orderBy: { id: 'asc' } });

  if (!configuracao) {
    // Não deveria acontecer (Asaas/Clicksign/WhatsApp já dependem desse
    // registro existir), mas não trava a tela por causa disso.
    return prisma.configuracao.create({ data: { empresa: 'VIME', ...dadosLimpos } });
  }

  return prisma.configuracao.update({
    where: { id: configuracao.id },
    data: dadosLimpos,
  });

};

// Histórico de negativação pra página de Serasa -- data/hora do envio,
// valor da dívida e quanto o provedor cobrou pelo serviço (pedido do
// usuário em 03/12/2026). Mesmo escopo por locador que o resto do
// Financeiro já respeita.
const historico = async (usuario) => {

  return prisma.receita.findMany({
    where: {
      ...filtroReceita(usuario),
      enviadaSerasaEm: { not: null },
    },
    include: {
      // contrato.arquivoDados é o PDF/foto do contrato em base64 --
      // omitido aqui pelo mesmo motivo de receitaService.listar.
      contrato: { omit: { arquivoDados: true }, include: { inquilino: true, kitnet: true, unidade: true } },
      inquilino: { include: { kitnet: { include: { unidade: true } } } },
    },
    orderBy: { enviadaSerasaEm: 'desc' },
  });

};

// Quem já é inadimplência de verdade (classificada no Financeiro) mas
// ainda não foi enviado ao Serasa (nem foi e já foi removido) -- pedido
// do usuário em 10/12/2026: lista de candidatos pra ele revisar e decidir
// quem manda, sem precisar lembrar de ir atrás um por um. Não manda nada
// sozinho: é só um levantamento, o envio continua sendo a ação manual
// que já existe (botão "Enviar ao Serasa" no Financeiro).
const candidatos = async (usuario) => {

  return prisma.receita.findMany({
    where: {
      ...filtroReceita(usuario),
      classificacaoInadimplencia: { not: null },
      NOT: { AND: [{ enviadaSerasaEm: { not: null } }, { removidaSerasaEm: null } ] },
    },
    include: {
      contrato: { omit: { arquivoDados: true }, include: { inquilino: true, kitnet: true, unidade: true } },
      inquilino: { include: { kitnet: { include: { unidade: true } } } },
    },
    orderBy: { classificadaInadimplenciaEm: 'desc' },
  });

};

module.exports = {
  obterConfiguracao,
  atualizarConfiguracao,
  historico,
  candidatos,
};
