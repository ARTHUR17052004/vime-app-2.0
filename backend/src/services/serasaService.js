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

module.exports = {
  obterConfiguracao,
  atualizarConfiguracao,
  historico,
};
