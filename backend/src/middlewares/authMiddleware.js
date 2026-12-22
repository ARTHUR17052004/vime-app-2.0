const jwt = require("jsonwebtoken");
const prisma = require("../config/prisma");

const authMiddleware = async (req, res, next) => {
  // O header vem da guia (cada uma com o seu usuário); o cookie é um só pro
  // navegador inteiro e só serve de reserva -- se ele vencesse, logar em outra
  // guia trocava o usuário das demais.
  const token =
    req.headers.authorization?.replace("Bearer ", "") ||
    req.cookies?.token;

  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Token não informado.",
    });
  }

  try {
    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET || "vime_secret_dev"
    );

    // perfil/locadorId/ativo vêm SEMPRE frescos do banco, nunca do JWT --
    // o token só prova quem é (id). O JWT é assinado no login e dura até
    // 30 dias no app instalado (ver authService.criarSessao); se
    // confiássemos nesses campos dele, um usuário realocado de locador
    // (ex.: SH -> ARA) ou desativado continuaria com o acesso ANTIGO até
    // o token vencer ou ele deslogar/logar de novo -- foi exatamente
    // assim que um contrato da SH vazou pra um usuário já da ARA no
    // mobile (token de 30 dias, nunca relogou). Mesmo princípio que
    // permissaoMiddleware já aplica pras permissões do perfil.
    const usuarioAtual = await prisma.usuario.findUnique({
      where: { id: decoded.id },
      include: { perfil: true },
    });

    if (!usuarioAtual || !usuarioAtual.ativo) {
      return res.status(401).json({
        success: false,
        message: "Sessão inválida. Faça login novamente.",
      });
    }

    // "Locador de trabalho": Administrador/Gerência/Operador enxergam todo
    // mundo por padrão (locadorId null no cadastro), mas podem escolher, só
    // na tela deles, focar num locador só (ARA ou SH) -- manda o id escolhido
    // nesse header, e toda consulta que já filtra por usuario.locadorId
    // (ver escopoLocador.js) passa a respeitar isso sozinha, sem precisar
    // mexer em cada uma. Só vale pra quem já é irrestrito -- Diretoria e
    // qualquer um com locador fixo no cadastro ignora o header (continua
    // só vendo o que já era mostrado pra ele).
    const perfilSemEspaco = (usuarioAtual.perfil?.nome || "").trim();
    const podeEscolherLocador = !usuarioAtual.locadorId && ["ADMINISTRADOR", "GERENCIA", "OPERADOR"].includes(perfilSemEspaco);
    const locadorEscolhido = req.headers["x-locador-filtro"];

    // Configuracao é singleton (uma linha só) -- buscada aqui sempre (não só
    // no bloco de manutenção abaixo) porque também guarda QUEM é o aprovador
    // fixo de Solicitações por WhatsApp (ver solicitacaoService.js). Esse
    // aprovador pode ter um locadorId próprio no cadastro dele (ex.: HEBERT,
    // que é DIRETORIA de um locador específico) e ainda assim precisa
    // enxergar/aprovar as solicitações SEM locador (criadas por quem vê o
    // sistema inteiro) que caem pra ele -- sem esse flag, filtroSolicitacao
    // (escopoLocador.js) nunca batia nelas e a solicitação sumia pro
    // aprovador, mesmo tendo chegado o aviso dele por WhatsApp certinho. Bug
    // relatado pelo usuário em 18/12/2026.
    const configuracao = await prisma.configuracao.findFirst({
      orderBy: { id: "asc" },
    });

    // Guardado à parte (não dá pra reconstruir depois de locadorId já ter
    // sido sobrescrito abaixo) -- usado pelo SABADO (ver
    // sabadoFerramentasService.js) pra saber se pode trocar de locador
    // dentro da própria pergunta ("quantas vazias tem na ARA?") ou se
    // esse usuário só enxerga o locador fixo dele mesmo.
    req.usuario = {
      id: usuarioAtual.id,
      nome: usuarioAtual.nome,
      email: usuarioAtual.email,
      perfil: perfilSemEspaco,
      perfilId: usuarioAtual.perfilId || null,
      ativo: usuarioAtual.ativo,
      locadorId: usuarioAtual.locadorId || null,
      podeEscolherLocador,
      aprovadorFixoSolicitacao: Boolean(configuracao?.aprovadorSolicitacaoId && configuracao.aprovadorSolicitacaoId === usuarioAtual.id),
      notificacoesAtivas: usuarioAtual.notificacoesAtivas,
    };

    // Valida contra o banco antes de aplicar -- esse header vem de uma
    // escolha salva no aparelho (localStorage, ver locadorFiltro.js no
    // front) e pode ficar apontando pra um locador que não existe mais
    // (ex.: id de um cadastro removido/trocado). Sem essa checagem, o
    // filtro batia zero em tudo (unidades, kitnets, contratos...) e o
    // usuário ficava sem enxergar nada, mesmo tendo permissão igual à
    // de qualquer outro -- bug relatado em 22/12/2026 (KESSE sem
    // conseguir escolher residência no cadastro de despesa).
    if (podeEscolherLocador && locadorEscolhido) {
      const locadorValido = await prisma.locador.findUnique({
        where: { id: locadorEscolhido },
        select: { id: true },
      });

      if (locadorValido) {
        req.usuario = { ...req.usuario, locadorId: locadorEscolhido };
      }
    }

    // Modo manutenção: só o Administrador continua passando -- todo o
    // resto (mesmo já logado) é barrado até ele desligar de novo.
    if (perfilSemEspaco !== "ADMINISTRADOR") {

      if (configuracao?.manutencaoAtiva) {
        return res.status(503).json({
          success: false,
          manutencao: true,
          message:
            configuracao.manutencaoMensagem ||
            "O sistema está em manutenção no momento. Tente novamente em breve.",
        });
      }

    }

    next();
  } catch (err) {
    console.log("Erro JWT:", err.message);

    return res.status(401).json({
      success: false,
      message: "Token inválido.",
    });
  }
};

module.exports = authMiddleware;
