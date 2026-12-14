import {
  LayoutDashboard,
  Building2,
  Home,
  Users,
  UserSquare2,
  FileText,
  Archive,
  ClipboardList,
  ShieldCheck,
  Wallet,
  Receipt,
  Bell,
  FileBarChart2,
  Bot,
  Settings,
  BadgeDollarSign,
  LifeBuoy,
  Sparkles,
  LayoutGrid,
  Zap,
  ShieldAlert,
  CalendarDays,
  Lock,
  MessageSquare,
  Terminal,
} from "lucide-react";

// `permissao` é a chave conferida contra usuario.permissoes (ver
// Sidebar.jsx) -- item sem `permissao` fica sempre visível. Quando
// tem mais de uma chave aceitável, usa `permissoes` (array, basta ter
// uma delas).
const menuConfig = [
  {
    title: "Menu",
    items: [
      {
        label: "Dashboard",
        href: "/",
        icon: LayoutDashboard,
        permissao: "dashboard.visualizar",
      },
      {
        label: "Assistente VIME",
        href: "/insights",
        icon: Sparkles,
        badge: "Beta",
        permissao: "insights.visualizar",
      },
      {
        // Era a aba "Visão geral" dentro de Assistente VIME -- virou
        // item próprio no menu (pedido do usuário: "melhor que dentro
        // de assistente"). Mesma permissão, porque é a mesma tela de
        // sempre, só mudou de endereço. Sem parênteses no rótulo --
        // "BY (Soluções Rápidas)" quebrava feio em 3 linhas na sidebar
        // estreita (o "BY" sozinho, depois "(Soluções"/"Rápidas)"
        // partidos pelo parêntese). O título da página continua com o
        // nome completo.
        label: "BI Soluções Rápidas",
        href: "/visao-geral",
        icon: LayoutGrid,
        permissao: "insights.visualizar",
      },
      {
        // Pedido do usuário em 04/12/2026: calendário pra gerência e
        // operação se atentarem às datas (contrato vencendo, cobrança a
        // vencer, vistoria agendada) + anotação livre por dia.
        label: "Agenda",
        href: "/agenda",
        icon: CalendarDays,
        permissao: "agenda.visualizar",
      },
      {
        // Diferente do "Assistente VIME" (Insights/SABADO, só explica
        // número já calculado) -- este tem acesso de verdade ao
        // código-fonte e ao banco, pra investigar bug/dúvida técnica.
        // Pedido do usuário em 14/12/2026.
        label: "Assistente Técnico",
        href: "/assistente",
        icon: Terminal,
        badge: "IA",
        permissao: "assistenteVime.usar",
      },
    ],
  },

  {
    // Ordem segue a sequência real de cadastro: precisa de um Locador
    // antes de criar a Residência dele, a Residência já gera as
    // Kitnets, e só com a Kitnet disponível dá pra cadastrar o
    // Inquilino nela.
    title: "Imóveis",
    items: [
      {
        label: "Locadores",
        href: "/locadores",
        icon: UserSquare2,
        permissao: "locadores.visualizar",
      },
      {
        label: "Residências",
        href: "/unidades",
        icon: Building2,
        permissao: "unidades.visualizar",
      },
      {
        label: "Kitnets",
        href: "/kitnets",
        icon: Home,
        permissao: "kitnets.visualizar",
      },
      {
        label: "Inquilinos",
        href: "/inquilinos",
        icon: Users,
        permissao: "inquilinos.visualizar",
      },
    ],
  },

  {
    title: "Operação",
    items: [
      {
        label: "Contratos",
        href: "/contratos",
        icon: FileText,
        permissao: "contratos.visualizar",
      },
      {
        label: "Arquivo de Contratos",
        href: "/contratos/arquivo",
        icon: Archive,
        iconSize: 24,
        permissao: "arquivoContratos.visualizar",
      },
      {
        label: "Solicitações",
        href: "/solicitacoes",
        icon: ClipboardList,
        permissao: "solicitacoes.visualizar",
      },
      {
        label: "Vistorias",
        href: "/vistorias",
        icon: ShieldCheck,
        permissao: "vistorias.visualizar",
      },
      {
        label: "Feedbacks",
        href: "/feedbacks",
        icon: MessageSquare,
        permissao: "feedbacks.visualizar",
      },
    ],
  },

  {
    title: "Financeiro",
    items: [
      {
        label: "Financeiro",
        href: "/financeiro",
        icon: Wallet,
        permissao: "financeiro.visualizar",
      },
      {
        label: "Relatórios",
        href: "/relatorios",
        icon: FileBarChart2,
        permissao: "relatorios.visualizar",
      },
      {
        label: "Contas",
        href: "/asaas-config",
        icon: BadgeDollarSign,
        permissao: "asaasConfig.visualizar",
      },
      {
        label: "Transações",
        href: "/asaas-transacoes",
        icon: Receipt,
        permissao: "asaasTransacoes.visualizar",
      },
    ],
  },

  {
    title: "Integrações",
    items: [
      {
        label: "Clicksign",
        href: "/clicksign",
        icon: FileText,
        badge: "Novo",
        permissao: "clicksign.visualizar",
      },
      {
        label: "WhatsApp IA",
        href: "/whatsapp",
        icon: Bot,
        badge: "IA",
        permissao: "whatsapp.visualizar",
      },
      {
        // Pedido do usuário em 02/12/2026: evolução da ferramenta de
        // teste do disjuntor -- agora é a visão de todas as kitnets
        // (consumo, limite, corte), não mais só 1 disjuntor avulso.
        label: "Rede de Energia",
        href: "/rede-de-energia",
        icon: Zap,
        permissao: "disjuntores.visualizar",
      },
      {
        // Mesma ideia da Rede de Energia, mas pra fechadura digital
        // (Tuya) de cada kitnet -- pedido do usuário em 08/12/2026.
        label: "Fechaduras",
        href: "/fechaduras",
        icon: Lock,
        permissao: "fechaduras.visualizar",
      },
      {
        // Pedido do usuário em 03/12/2026: mesma ideia de página de
        // configuração que Clicksign/WhatsApp/Contas já têm -- guarda o
        // provedor usado e o histórico de negativação (data, hora e
        // custo do serviço).
        label: "Serasa",
        href: "/serasa",
        icon: ShieldAlert,
        permissao: "serasa.visualizar",
      },
    ],
  },

  {
    title: "Administração",
    items: [
      {
        label: "Administração",
        href: "/administracao",
        icon: ShieldCheck,
        permissoes: ["usuarios.visualizar", "perfis.visualizar", "permissoes.visualizar", "auditoria.visualizar", "logs.visualizar"],
      },
    ],
  },

  {
    title: "Sistema",
    items: [
      {
        label: "Suporte Técnico",
        href: "/suporte",
        icon: LifeBuoy,
        permissao: "suporte.visualizar",
      },
      {
        label: "Notificações",
        href: "/notificacoes",
        icon: Bell,
      },
      {
        label: "Configurações",
        href: "/configuracoes",
        icon: Settings,
        permissao: "configuracoes.visualizar",
      },
    ],
  },
];

export default menuConfig;
