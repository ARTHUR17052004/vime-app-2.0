const fs = require("fs");
const path = require("path");
const prisma = require("../config/prisma");
const {
  filtroUnidade,
  filtroKitnet,
  filtroContrato,
  filtroInquilino,
  filtroReceita,
  filtroDespesa,
  filtroVistoria,
  filtroSolicitacao,
  filtroFeedback,
} = require("../utils/escopoLocador");

/*
  Ferramentas do Assistente Vime -- diferente do SABADO (que só explica
  número já calculado pelas regras de negócio do sistema), este tem
  acesso de verdade ao código-fonte (ler arquivo, buscar texto) e ao
  banco (consulta genérica via Prisma), pra investigar bug/dúvida igual
  um desenvolvedor faria. Pedido do usuário em 14/12/2026: "quero
  alguém que consiga encontrar informações, obter dados direto do cod,
  e não só do sistema".

  Em troca da flexibilidade, três travas que nunca dependem do que o
  modelo "decide" fazer -- são aplicadas aqui, no código, antes de
  qualquer dado sair:
  1) leitura de arquivo e busca de texto só dentro de pastas de código
     allowlisted (nunca .env, nunca fora do repositório).
  2) consulta ao banco nunca executa SQL cru -- só os métodos de
     LEITURA do Prisma (findMany/findFirst/count/groupBy/aggregate),
     numa lista fixa de modelos (nunca os que guardam segredo de
     verdade: credenciais de gateway, biometria, código de fechadura).
  3) todo campo sensível (senha, token, chave, segredo) é apagado do
     resultado antes de voltar pro modelo, não importa o que foi pedido.
*/

const RAIZ_REPO = path.resolve(__dirname, "../../..");

const PASTAS_PERMITIDAS = [
  path.join(RAIZ_REPO, "backend", "src"),
  path.join(RAIZ_REPO, "backend", "prisma"),
  path.join(RAIZ_REPO, "frontend", "src"),
  path.join(RAIZ_REPO, "docs"),
];

const PASTAS_IGNORADAS = new Set(["node_modules", ".git", ".next", "dist", "build", "coverage"]);

const EXTENSOES_TEXTO = new Set([
  ".js", ".jsx", ".ts", ".tsx", ".json", ".prisma", ".md", ".sql", ".css", ".txt",
]);

const TAMANHO_MAX_ARQUIVO = 60_000; // chars -- lido, não a resposta final
const LIMITE_RESULTADOS_BUSCA = 40;

// Resolve o caminho pedido contra a raiz do repo e confere que ficou
// DENTRO de uma pasta permitida -- sem isso, "../../../.env" ou um
// caminho absoluto pra fora do repo vazava segredo de verdade.
function resolverCaminhoSeguro(caminhoPedido) {

  const absoluto = path.resolve(RAIZ_REPO, caminhoPedido || "");

  const permitido = PASTAS_PERMITIDAS.some((pasta) => {
    const comBarra = pasta.endsWith(path.sep) ? pasta : pasta + path.sep;
    return absoluto === pasta || absoluto.startsWith(comBarra);
  });

  if (!permitido) {
    throw new Error(
      `Caminho fora das pastas permitidas. Só é possível ler dentro de: ${PASTAS_PERMITIDAS.map((p) => path.relative(RAIZ_REPO, p)).join(", ")}.`
    );
  }

  return absoluto;

}

async function lerArquivo(_usuario, { caminho } = {}) {

  if (!caminho) return { erro: "Informe o caminho do arquivo (ex.: backend/src/services/receitaService.js)." };

  const absoluto = resolverCaminhoSeguro(caminho);

  let conteudo;

  try {
    conteudo = fs.readFileSync(absoluto, "utf8");
  } catch (erro) {
    if (erro.code === "ENOENT") return { erro: `Arquivo não encontrado: ${caminho}` };
    if (erro.code === "EISDIR") return { erro: `"${caminho}" é uma pasta, não um arquivo. Use buscar_codigo pra listar/procurar dentro dela.` };
    throw erro;
  }

  const truncado = conteudo.length > TAMANHO_MAX_ARQUIVO;
  const texto = truncado ? conteudo.slice(0, TAMANHO_MAX_ARQUIVO) : conteudo;

  return {
    caminho,
    truncado,
    totalLinhas: conteudo.split("\n").length,
    conteudo: texto,
  };

}

function* arquivosDaArvore(pastaAbsoluta) {

  let entradas;

  try {
    entradas = fs.readdirSync(pastaAbsoluta, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entrada of entradas) {

    if (PASTAS_IGNORADAS.has(entrada.name)) continue;

    const caminhoAbsoluto = path.join(pastaAbsoluta, entrada.name);

    if (entrada.isDirectory()) {
      yield* arquivosDaArvore(caminhoAbsoluto);
    } else if (EXTENSOES_TEXTO.has(path.extname(entrada.name))) {
      yield caminhoAbsoluto;
    }

  }

}

async function buscarCodigo(_usuario, { padrao, pasta } = {}) {

  if (!padrao || !String(padrao).trim()) return { erro: "Informe o texto/padrão a buscar." };

  const raizBusca = pasta ? resolverCaminhoSeguro(pasta) : null;
  const raizes = raizBusca ? [raizBusca] : PASTAS_PERMITIDAS;

  let regex;

  try {
    regex = new RegExp(padrao, "i");
  } catch {
    // Padrão não é regex válido -- trata como texto literal.
    regex = new RegExp(padrao.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  }

  const resultados = [];

  for (const raiz of raizes) {

    for (const arquivoAbsoluto of arquivosDaArvore(raiz)) {

      if (resultados.length >= LIMITE_RESULTADOS_BUSCA) break;

      let conteudo;

      try {
        const stat = fs.statSync(arquivoAbsoluto);
        if (stat.size > 500_000) continue; // pula arquivo gigante
        conteudo = fs.readFileSync(arquivoAbsoluto, "utf8");
      } catch {
        continue;
      }

      const linhas = conteudo.split("\n");

      for (let i = 0; i < linhas.length; i++) {

        if (regex.test(linhas[i])) {

          resultados.push({
            arquivo: path.relative(RAIZ_REPO, arquivoAbsoluto).replace(/\\/g, "/"),
            linha: i + 1,
            trecho: linhas[i].trim().slice(0, 300),
          });

          if (resultados.length >= LIMITE_RESULTADOS_BUSCA) break;

        }

      }

    }

    if (resultados.length >= LIMITE_RESULTADOS_BUSCA) break;

  }

  return {
    padrao,
    totalEncontrado: resultados.length,
    limitado: resultados.length >= LIMITE_RESULTADOS_BUSCA,
    resultados,
  };

}

// Modelos liberados pra consulta genérica, cada um com a função de
// escopo (filtroX) que o resto do sistema já usa pra restringir por
// locador -- quem só enxerga uma empresa continua só enxergando ela
// aqui também. Modelo que não tem escopo definido (ex.: Usuario,
// Perfil, Locador, LogSistema, Auditoria) só é liberado pra quem vê o
// sistema inteiro (sem locadorId) -- nunca dá pra garantir o filtro
// certo genericamente, então prefere bloquear a arriscar vazar dado de
// outra empresa.
const MODELOS_COM_ESCOPO = {
  Unidade: filtroUnidade,
  Kitnet: filtroKitnet,
  Contrato: filtroContrato,
  ContratoAditivo: null,
  Inquilino: filtroInquilino,
  Receita: filtroReceita,
  Despesa: filtroDespesa,
  Vistoria: filtroVistoria,
  VistoriaMissao: null,
  Ocorrencia: null,
  Solicitacao: filtroSolicitacao,
  SolicitacaoMensagem: null,
  Chamado: null,
  ChamadoMensagem: null,
  FeedbackInquilino: filtroFeedback,
  Notificacao: null,
  Auditoria: null,
  LogSistema: null,
  Usuario: null,
  Perfil: null,
  Locador: null,
  Configuracao: null,
  SnapshotOcupacao: null,
  Feriado: null,
  AgendaNota: null,
  KanbanLista: null,
  KanbanCartao: null,
  RelatorioAgendado: null,
};

// NUNCA liberados pra essa ferramenta -- modelos que só guardam
// segredo/credencial de verdade (chave de API de banco/gateway, token
// OAuth, biometria, código de fechadura, inscrição push). Investigar
// bug não precisa disso, e o risco de vazar é alto demais.
const MODELOS_BLOQUEADOS = new Set([
  "ContaPagamento",
  "CredencialBiometria",
  "FechaduraCredencial",
  "ConfiguracaoWhatsapp",
  "PushSubscription",
  "SignatarioFixo",
]);

const ACOES_PERMITIDAS = new Set(["findMany", "findFirst", "count", "groupBy", "aggregate"]);

const LIMITE_REGISTROS = 30;

// Nome de campo que nunca pode sair no resultado, não importa o que
// foi pedido no select/include -- varredura por substring (minúsculo)
// pra pegar variações (senha, senhaHash, apiKey, clicksignToken...).
const PEDACOS_CAMPO_SENSIVEL = [
  "senha", "credencia", "token", "apikey", "api_key", "secret", "segredo",
  "biometria", "webhook",
];

function campoSensivel(nomeCampo) {
  const minusculo = nomeCampo.toLowerCase();
  return PEDACOS_CAMPO_SENSIVEL.some((pedaco) => minusculo.includes(pedaco));
}

// Remove recursivamente qualquer campo sensível do resultado antes de
// devolver pro modelo -- última linha de defesa, mesmo que o select
// pedido já devesse ter evitado.
function sanitizar(valor) {

  if (Array.isArray(valor)) return valor.map(sanitizar);

  if (valor && typeof valor === "object" && !(valor instanceof Date)) {
    const limpo = {};
    for (const [chave, v] of Object.entries(valor)) {
      if (campoSensivel(chave)) continue;
      limpo[chave] = sanitizar(v);
    }
    return limpo;
  }

  return valor;

}

async function consultarDados(usuario, { modelo, acao, argumentos } = {}) {

  if (!modelo) return { erro: "Informe o modelo (ex.: Receita, Kitnet, Inquilino)." };

  if (MODELOS_BLOQUEADOS.has(modelo)) {
    return { erro: `Modelo "${modelo}" não é liberado pra essa ferramenta (guarda credencial/segredo).` };
  }

  if (!(modelo in MODELOS_COM_ESCOPO)) {
    return { erro: `Modelo "${modelo}" não existe ou não é liberado. Modelos disponíveis: ${Object.keys(MODELOS_COM_ESCOPO).join(", ")}.` };
  }

  const acaoFinal = acao || "findMany";

  if (!ACOES_PERMITIDAS.has(acaoFinal)) {
    return { erro: `Ação "${acaoFinal}" não permitida. Use: ${[...ACOES_PERMITIDAS].join(", ")}.` };
  }

  const funcaoEscopo = MODELOS_COM_ESCOPO[modelo];

  if (!funcaoEscopo && usuario?.locadorId) {
    return { erro: `Modelo "${modelo}" não tem escopo por empresa definido -- não é liberado pra quem só enxerga uma empresa do sistema.` };
  }

  const chaveModelo = modelo.charAt(0).toLowerCase() + modelo.slice(1);

  if (!prisma[chaveModelo]) {
    return { erro: `Modelo "${modelo}" não existe no banco.` };
  }

  let args = {};

  try {
    args = typeof argumentos === "string" ? JSON.parse(argumentos) : (argumentos || {});
  } catch {
    return { erro: "Argumentos inválidos (precisa ser um objeto JSON válido)." };
  }

  // Nunca confia no "where" vindo do modelo pra aplicar o escopo -- o
  // escopo real é sempre calculado aqui e combinado por cima.
  if (funcaoEscopo) {
    const escopo = funcaoEscopo(usuario);
    if (Object.keys(escopo).length > 0) {
      args.where = args.where ? { AND: [args.where, escopo] } : escopo;
    }
  }

  if (acaoFinal === "findMany" || acaoFinal === "findFirst") {
    args.take = Math.min(Number(args.take) || LIMITE_REGISTROS, LIMITE_REGISTROS);
  }

  try {

    const resultado = await prisma[chaveModelo][acaoFinal](args);

    return {
      modelo,
      acao: acaoFinal,
      limitado: Array.isArray(resultado) && resultado.length >= LIMITE_REGISTROS,
      resultado: sanitizar(resultado),
    };

  } catch (erro) {
    return { erro: `Falha na consulta: ${erro.message}` };
  }

}

const FERRAMENTAS = [
  {
    name: "ler_arquivo",
    description: "Lê o conteúdo de um arquivo do código-fonte do sistema (backend, frontend, schema do banco ou docs). Caminho relativo à raiz do repositório, ex.: \"backend/src/services/receitaService.js\".",
    input_schema: {
      type: "object",
      properties: {
        caminho: { type: "string", description: "Caminho relativo do arquivo." },
      },
      required: ["caminho"],
    },
  },
  {
    name: "buscar_codigo",
    description: "Busca um texto ou padrão (regex simples) dentro do código-fonte (backend, frontend, schema, docs), tipo um grep. Devolve arquivo, linha e trecho de cada ocorrência (até 40 resultados).",
    input_schema: {
      type: "object",
      properties: {
        padrao: { type: "string", description: "Texto ou regex a buscar." },
        pasta: { type: "string", description: "Opcional: restringir a busca a uma subpasta (ex.: \"backend/src/services\")." },
      },
      required: ["padrao"],
    },
  },
  {
    name: "consultar_dados",
    description:
      "Consulta dados reais do banco do sistema (só leitura). Modelos disponíveis: " +
      Object.keys(MODELOS_COM_ESCOPO).join(", ") +
      ". Use argumentos no formato Prisma (where, select, include, orderBy, take) como uma string JSON.",
    input_schema: {
      type: "object",
      properties: {
        modelo: { type: "string", description: "Nome do modelo (ex.: Receita, Kitnet, Inquilino)." },
        acao: { type: "string", enum: ["findMany", "findFirst", "count", "groupBy", "aggregate"], description: "Padrão: findMany." },
        argumentos: { type: "string", description: "Argumentos do Prisma como string JSON, ex.: '{\"where\":{\"status\":\"ATRASADA\"},\"take\":10}'." },
      },
      required: ["modelo"],
    },
  },
];

const EXECUTORES = {
  ler_arquivo: lerArquivo,
  buscar_codigo: buscarCodigo,
  consultar_dados: consultarDados,
};

async function executar(nome, usuario, argumentos) {

  const executor = EXECUTORES[nome];

  if (!executor) return { erro: `Ferramenta "${nome}" não existe.` };

  try {
    return await executor(usuario, argumentos || {});
  } catch (erro) {
    return { erro: `Falha ao executar "${nome}": ${erro.message}` };
  }

}

module.exports = { FERRAMENTAS, executar };
