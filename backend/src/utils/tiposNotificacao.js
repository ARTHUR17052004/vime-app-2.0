// Catálogo dos tipos de notificação que o administrador pode ligar/desligar
// (tela Administração > Notificações). O tipo é descoberto pelo título
// que cada serviço já usa em notificacaoService.criar() -- assim nenhum
// dos ~20 pontos que criam notificação precisou mudar.
//
// Sem linha na tabela NotificacaoConfig, o tipo continua ligado (é o
// comportamento de sempre): só muda algo depois que o admin desliga.

const TIPOS = [
  {
    chave: "KITNET_VAZIA", grupo: "Imóveis", rotulo: "Kitnet vazia",
    descricao: "Avisa todo dia enquanto uma kitnet passar de 72h sem ser locada.",
    titulos: ["Kitnet vazia"],
    variaveis: ["kitnet", "unidade", "dias"],
    mensagemPadrao: "{{kitnet}} ({{unidade}}) está vazia há {{dias}} dia(s) sem ser locada.",
  },
  {
    chave: "VISTORIA_NOVA", grupo: "Imóveis", rotulo: "Nova vistoria",
    descricao: "Quando uma vistoria é cadastrada.",
    titulos: ["Nova vistoria"],
    variaveis: ["titulo"],
    mensagemPadrao: "🔍 Nova vistoria na área: \"{{titulo}}\". Bora conferir quando der!",
  },
  {
    chave: "VISTORIA_PENDENTE", grupo: "Imóveis", rotulo: "Vistoria pendente",
    descricao: "Avisa assim que a vistoria entra nas últimas 72h antes do prazo, e todo dia enquanto continuar sem resposta.",
    titulos: ["Vistoria pendente"],
    variaveis: ["titulo", "local", "prazo"],
    mensagemPadrao: "🕒 Psst! A vistoria \"{{titulo}}\" ({{local}}) continua pendente -- o prazo é {{prazo}}.",
  },
  {
    chave: "VISTORIA_ATRASADA", grupo: "Imóveis", rotulo: "Vistoria atrasada",
    descricao: "Avisa assim que o prazo vence sem resposta, e todo dia enquanto continuar atrasada.",
    titulos: ["Vistoria atrasada"],
    variaveis: ["titulo", "local", "dias"],
    mensagemPadrao: "⏰ Psst! A vistoria \"{{titulo}}\" ({{local}}) já passou do prazo há {{dias}} dia(s). Dá um tempinho pra resolver isso hoje?",
  },
  {
    chave: "VISTORIA_ENTREGA_VAZIA", grupo: "Imóveis", rotulo: "Vistoria urgente (kitnet vazia)",
    descricao: "Toca um alerta mais forte: uma kitnet acabou de ficar vazia e já tem vistoria de entrega esperando (pro Zelador).",
    titulos: ["Vistoria urgente: kitnet vazia"],
    variaveis: ["kitnet", "unidade", "endereco"],
    mensagemPadrao: "🔑🚨 {{kitnet}} ({{unidade}}) acabou de ficar vazia! ({{endereco}}) Vai lá conferir a entrega assim que puder.",
  },

  {
    chave: "CONTRATO_VENCENDO", grupo: "Contratos", rotulo: "Contrato próximo do vencimento",
    descricao: "Contrato ativo que vence nos próximos dias.",
    titulos: ["Contrato próximo do vencimento"],
    variaveis: ["inquilino", "prazo", "data"],
    mensagemPadrao: "O contrato de {{inquilino}} vence {{prazo}} ({{data}}).",
  },
  {
    chave: "CONTRATO_NOVO", grupo: "Contratos", rotulo: "Novo contrato criado",
    descricao: "Quando um contrato é cadastrado.",
    titulos: ["Novo contrato criado"],
    variaveis: ["inquilino", "kitnet"],
    mensagemPadrao: "Contrato de {{inquilino}} na kitnet {{kitnet}} foi criado.",
  },
  {
    chave: "CONTRATO_ENCERRADO", grupo: "Contratos", rotulo: "Contrato encerrado",
    descricao: "Quando um contrato é encerrado.",
    titulos: ["Contrato encerrado"],
    variaveis: ["contrato"],
    mensagemPadrao: "Contrato {{contrato}} foi encerrado.",
  },
  {
    chave: "QUEBRA_DE_CONTRATO", grupo: "Contratos", rotulo: "Quebra de contrato",
    descricao: "Excluir inquilino, excluir/encerrar contrato ou excluir kitnet ANTES do dataFim do contrato (exige motivo + observação + senha pra fazer isso).",
    titulos: ["QUEBRA DE CONTRATO"],
    variaveis: ["usuario", "contexto", "motivo", "observacao"],
    mensagemPadrao: "{{usuario}} registrou quebra de contrato -- {{contexto}} (motivo: {{motivo}}). Observação: {{observacao}}",
  },
  {
    chave: "CONTRATO_ASSINATURA", grupo: "Contratos", rotulo: "Assinatura digital (Clicksign)",
    descricao: "Contrato enviado, assinado ou cancelado na Clicksign -- as 3 situações usam a mesma mensagem personalizada, se você definir uma.",
    titulos: ["Contrato enviado para assinatura", "Contrato assinado", "Contrato cancelado na Clicksign", "Aditivo enviado para assinatura"],
    variaveis: ["inquilino", "situacao"],
    mensagemPadrao: "Contrato de {{inquilino}}: {{situacao}}.",
  },

  {
    chave: "COBRANCA_PAGA", grupo: "Financeiro", rotulo: "Cobrança paga",
    descricao: "Pagamento confirmado (Asaas, Banco do Brasil, EFI ou BRB).",
    titulos: ["Cobrança paga"],
    variaveis: ["descricao", "inquilino", "valor", "banco"],
    mensagemPadrao: "{{descricao}} ({{inquilino}}) -- R$ {{valor}} foi confirmado como pago no {{banco}}.",
  },
  {
    chave: "COBRANCA_ATRASADA", grupo: "Financeiro", rotulo: "Cobrança atrasada",
    descricao: "Cobrança que venceu sem pagamento.",
    titulos: ["Cobrança atrasada"],
    variaveis: ["descricao", "inquilino", "valor"],
    mensagemPadrao: "{{descricao}} ({{inquilino}}) -- R$ {{valor}} venceu e ainda não foi pago.",
  },
  {
    // Era só "mudança de valor" -- pedido depois virou qualquer edição
    // de uma cobrança já lançada (exige senha + motivo pra fazer isso).
    chave: "EDICAO_COBRANCA", grupo: "Financeiro", rotulo: "Edição de cobrança",
    descricao: "Alguém editou uma cobrança já lançada -- descrição, categoria, valor ou vencimento (exige senha + motivo pra fazer isso).",
    titulos: ["EDIÇÃO DE COBRANÇA"],
    variaveis: ["usuario", "descricao", "motivo", "alteracoes"],
    mensagemPadrao: "{{usuario}} editou \"{{descricao}}\" (motivo: {{motivo}}): {{alteracoes}}.",
  },
  {
    chave: "EXCLUSAO_BOLETO", grupo: "Financeiro", rotulo: "Exclusão de boleto",
    descricao: "Alguém excluiu uma cobrança de vez (exige senha + motivo pra fazer isso).",
    titulos: ["EXCLUSÃO DE BOLETO"],
    variaveis: ["usuario", "descricao", "valor", "motivo"],
    mensagemPadrao: "{{usuario}} excluiu \"{{descricao}}\" (R$ {{valor}}) -- motivo: {{motivo}}.",
  },
  {
    chave: "COBRANCA_NAO_ENVIADA", grupo: "Financeiro", rotulo: "Cobrança não enviada ao banco",
    descricao: "Cobrança perto de vencer (ou já vencida) que nunca foi enviada a banco nenhum -- avisa a equipe todo dia enquanto continuar sem ser enviada.",
    titulos: ["COBRANÇA NÃO ENVIADA"],
    variaveis: ["inquilino", "kitnet", "valor", "vencimento"],
    mensagemPadrao: "{{inquilino}} (kitnet {{kitnet}}) -- R$ {{valor}} vence/venceu em {{vencimento}} e ainda não foi enviada a nenhum banco.",
  },
  {
    chave: "RECEITAS_EMITIDAS", grupo: "Financeiro", rotulo: "Receitas emitidas (dia 20)",
    descricao: "Todo dia 20, quando o sistema emite as cobranças de aluguel do mês seguinte (Pendente, ainda não enviadas ao banco).",
    titulos: ["RECEITAS EMITIDAS"],
    variaveis: ["quantidade"],
    mensagemPadrao: "{{quantidade}} receita(s) de aluguel do mês que vem foram emitidas (Pendente, ainda não enviadas ao banco). O disparo automático ao banco acontece no dia 01.",
  },
  {
    chave: "DISPARO_RECEITAS_PROXIMO", grupo: "Financeiro", rotulo: "Disparo de cobranças se aproximando",
    descricao: "Lembretes de 5 dias e 24 horas antes do disparo automático das cobranças de aluguel aos bancos (dia 01).",
    titulos: ["DISPARO DE COBRANÇAS EM 5 DIAS", "DISPARO DE COBRANÇAS EM 24 HORAS"],
    variaveis: ["prazo", "quantidade"],
    mensagemPadrao: "Faltam {{prazo}} para o disparo automático de {{quantidade}} cobrança(s) de aluguel aos bancos. Revise/edite o que precisar no Financeiro antes do dia 01.",
  },
  {
    chave: "DISPARO_RECEITAS_REALIZADO", grupo: "Financeiro", rotulo: "Disparo automático de cobranças (dia 01)",
    descricao: "Todo dia 01, resumo de quantas cobranças de aluguel foram enviadas automaticamente aos bancos (e quantas falharam, se alguma).",
    titulos: ["DISPARO AUTOMATICO DE COBRANCAS"],
    variaveis: ["enviadas", "falhas"],
    mensagemPadrao: "{{enviadas}} cobrança(s) de aluguel enviada(s) automaticamente aos bancos hoje.",
  },

  {
    chave: "SOLICITACAO_NOVA", grupo: "Solicitações", rotulo: "Nova solicitação",
    descricao: "Quando alguém abre uma solicitação.",
    titulos: ["Nova solicitação"],
    variaveis: ["autor", "titulo", "numero"],
    mensagemPadrao: "🛠️ {{autor}} abriu a solicitação \"{{titulo}}\" ({{numero}}). Dá uma olhada quando puder!",
  },
  {
    chave: "SOLICITACAO_ATUALIZADA", grupo: "Solicitações", rotulo: "Solicitação classificada ou respondida",
    descricao: "Classificação e novas respostas nas solicitações -- as 2 situações usam a mesma mensagem personalizada, se você definir uma.",
    titulos: ["Solicitação classificada", "Nova resposta em solicitação"],
    variaveis: ["autor", "referencia", "situacao"],
    mensagemPadrao: "{{autor}}: {{situacao}} em {{referencia}}.",
  },
  {
    chave: "SOLICITACAO_APROVACAO", grupo: "Solicitações", rotulo: "Solicitação aguardando aprovação (aprovador)",
    descricao: "Avisa, em amarelo/urgente, o(s) usuário(s) do locador (ou o aprovador fixo, sem locador) que uma solicitação está esperando aprovação deles.",
    titulos: ["Solicitação aguardando sua aprovação"],
    variaveis: ["autor", "titulo", "numero"],
    mensagemPadrao: "{{autor}} abriu a solicitação \"{{titulo}}\" ({{numero}}) e está esperando sua aprovação.",
  },
  {
    chave: "SOLICITACAO_PRAZO", grupo: "Solicitações", rotulo: "Solicitação com prazo vencido",
    descricao: "Solicitação que passou do prazo sem ser atendida.",
    titulos: ["Solicitação com prazo vencido"],
    variaveis: ["titulo", "numero", "dias"],
    mensagemPadrao: "⏰ Ei, a solicitação \"{{titulo}}\" ({{numero}}) está esperando há {{dias}} dia(s) além do prazo. Vamos dar aquela resolvida?",
  },

  {
    chave: "CHAMADO", grupo: "Suporte", rotulo: "Chamados de suporte",
    descricao: "Novo chamado e respostas no suporte técnico -- as situações usam a mesma mensagem personalizada, se você definir uma.",
    titulos: ["Novo chamado de suporte", "Chamado atualizado", "Nova resposta em chamado"],
    variaveis: ["autor", "titulo", "numero", "situacao"],
    mensagemPadrao: "{{autor}}: {{situacao}} ({{titulo}} -- {{numero}}).",
  },

  {
    chave: "FEEDBACK_NOVO", grupo: "Feedbacks", rotulo: "Novo feedback de inquilino",
    descricao: "Quando um inquilino envia um feedback pelo QR Code da kitnet.",
    titulos: ["Novo feedback de inquilino"],
    variaveis: ["kitnet", "categoria"],
    mensagemPadrao: "📋 Novo feedback da kitnet {{kitnet}} -- categoria: {{categoria}}.",
  },

  // Sem variaveis/mensagemPadrao de propósito -- a "mensagem" aqui É o
  // texto literal recebido no WhatsApp, não dá pra padronizar com
  // placeholder.
  //
  // permissaoNecessaria: quem não tem "whatsapp.visualizar" (Permissões
  // > WhatsApp) não recebe esse aviso em NENHUM canal (sino, push,
  // WhatsApp pra equipe), mesmo que o perfil dele esteja marcado em
  // "Quem recebe" aqui -- as duas travas (permissão de ver o módulo e
  // "quem recebe" desse tipo) agora se combinam de verdade (ver
  // notificacaoService.criar). Sem isso, desligar "visualizar" pro
  // perfil não impedia a notificação de mensagem nova continuar
  // chegando -- bug relatado em 11/11/2026.
  { chave: "WHATSAPP_MENSAGEM", grupo: "WhatsApp", rotulo: "Nova mensagem no WhatsApp", descricao: "Mensagem recebida de um contato.", prefixos: ["Nova mensagem de "], permissaoNecessaria: "whatsapp.visualizar" },
];

// Comparação sempre em maiúsculas -- notificacaoService.criar() agora
// salva todo título em caixa alta (pedido explícito, pra dar pra
// bater o olho e decidir na hora se vale abrir), mas esse catálogo
// continua com a grafia "normal" de cada título (mais fácil de ler
// aqui no código); sem isso, nada bateria mais com POR_TITULO/prefixos
// depois da mudança.
const emMaiusculas = (texto) => (texto || "").toUpperCase();

const POR_TITULO = new Map();
TIPOS.forEach((t) => (t.titulos || []).forEach((titulo) => POR_TITULO.set(emMaiusculas(titulo), t.chave)));

// Notificação que não bate com nenhum tipo do catálogo (ex.: as de
// teste) fica sempre ligada -- "OUTROS" não aparece pra configurar.
const tipoDe = ({ titulo }) => {

  const tituloMaiusculo = emMaiusculas(titulo);

  if (POR_TITULO.has(tituloMaiusculo)) return POR_TITULO.get(tituloMaiusculo);

  const porPrefixo = TIPOS.find((t) => (t.prefixos || []).some((p) => tituloMaiusculo.startsWith(emMaiusculas(p))));

  return porPrefixo ? porPrefixo.chave : "OUTROS";

};

module.exports = { TIPOS, tipoDe };
