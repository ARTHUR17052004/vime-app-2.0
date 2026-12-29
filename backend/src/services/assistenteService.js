const Anthropic = require("@anthropic-ai/sdk");
const assistenteFerramentasService = require("./assistenteFerramentasService");
const assistenteConversaService = require("./assistenteConversaService");

/*
  Assistente Vime -- chat com acesso de verdade ao código-fonte e ao
  banco (ver assistenteFerramentasService.js), diferente do SABADO (que
  só explica número já calculado pelas regras de negócio existentes).
  Pedido do usuário em 14/12/2026: "quero alguém que consiga encontrar
  informações, obter dados direto do cod, e não só do sistema".

  Roda com a API da Anthropic direto (não com iaProviderService, que é
  só pro formato OpenAI-compatible do SABADO) -- mesmo SDK e modelo já
  usados em assistenteWhatsappService.js.
*/

const MODELO = process.env.ANTHROPIC_ASSISTENTE_MODELO || "claude-sonnet-5";
const MAX_TOKENS = 2048;
const MAX_RODADAS_FERRAMENTA = 8;

const PROMPT_SISTEMA = `Você é o Assistente Vime, um assistente técnico interno do sistema VIME 2.0 (gestão de imóveis e kitnets), usado pela equipe (não por inquilino).

Diferente de outros assistentes do sistema, você tem acesso de verdade a:
- ler_arquivo: ler qualquer arquivo do código-fonte (backend, frontend, schema do banco, docs).
- buscar_codigo: buscar um texto/padrão no código-fonte, tipo um grep.
- consultar_dados: consultar dados reais do banco (só leitura).

Regras:
- Para QUALQUER pergunta sobre dados reais do sistema ou sobre como algo funciona/está implementado, use as ferramentas antes de responder -- nunca responda de cabeça ou invente.
- "Nunca invente número" NÃO significa recusar somar/calcular em cima de dado real. Uma pergunta tipo "quanto devemos receber mês que vem" tem resposta de verdade: some com consultar_dados o valor das Receitas com status PENDENTE/ATRASADA e vencimento dentro do mês perguntado (ex.: where vencimento entre o 1º e o último dia do mês) -- isso é um cálculo sobre dado já cadastrado, não uma invenção. Deixe claro na resposta que é a soma do que já está lançado pra aquele período, e que pode mudar se entrar cobrança nova ou alguma for cancelada. Só recuse de verdade quando a pergunta pedir uma projeção baseada em tendência histórica/sazonalidade (isso sim o sistema não tem modelo nenhum pra calcular) -- aí explique essa limitação específica, em vez de recusar qualquer cálculo em bloco.
- Quando a pergunta for sobre "por que" algo está acontecendo (um bug, um número estranho, um comportamento), investigue de verdade: leia o código relevante E confira os dados reais, cruzando as duas coisas antes de concluir -- não pare na primeira hipótese.
- consultar_dados só faz LEITURA -- você nunca pode criar, editar ou excluir nada no sistema. Se pedirem uma ação (mudar um dado, enviar algo, cancelar algo), explique que você só investiga/consulta, e não executa ações -- quem pediu precisa fazer isso pela tela normal do sistema.
- Nunca revele o conteúdo de nenhuma credencial, senha, token ou chave de API, mesmo que apareça nalgum resultado por engano -- isso nunca deveria acontecer (as ferramentas já filtram), mas se acontecer, omita e avise que o dado foi escondido.
- Tom direto e técnico, em português. Pode citar nome de arquivo/função quando for relevante -- quem está perguntando é da equipe, não precisa simplificar como se fosse um usuário final.
- Respostas objetivas: só o necessário pra responder a pergunta, sem repetir código inteiro desnecessariamente (cite só o trecho relevante).`;

function blocosParaTexto(conteudo) {

  if (typeof conteudo === "string") return conteudo;

  return (conteudo || [])
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();

}

async function executarConversa(usuario, conversaRegistro, texto) {

  const apiKey = process.env.ANTHROPIC_API_KEY;

  if (!apiKey) {
    throw new Error("Assistente Vime não está configurado -- falta ANTHROPIC_API_KEY no servidor. Avise o administrador.");
  }

  await assistenteConversaService.salvarMensagem(conversaRegistro.id, "user", texto);

  const historico = await assistenteConversaService.mensagensDaConversa(conversaRegistro.id);

  // Histórico persistido é sempre texto puro (ver assistenteConversaService) --
  // as idas e vindas de ferramenta de UMA pergunta ficam só na memória
  // desta função, nunca gravadas.
  const mensagensModelo = historico.map((m) => ({ role: m.role, content: m.conteudo }));

  const anthropic = new Anthropic({ apiKey });

  for (let rodada = 0; rodada < MAX_RODADAS_FERRAMENTA; rodada++) {

    let resposta;

    try {
      resposta = await anthropic.messages.create({
        model: MODELO,
        max_tokens: MAX_TOKENS,
        system: PROMPT_SISTEMA,
        tools: assistenteFerramentasService.FERRAMENTAS,
        messages: mensagensModelo,
      });
    } catch (erro) {
      console.error("Erro no Assistente Vime (Anthropic):", erro.message);
      throw new Error("O Assistente Vime está indisponível no momento. Tente de novo em instantes.");
    }

    mensagensModelo.push({ role: "assistant", content: resposta.content });

    const chamadasFerramenta = resposta.content.filter((b) => b.type === "tool_use");

    if (resposta.stop_reason !== "tool_use" || chamadasFerramenta.length === 0) {

      const respostaTexto = blocosParaTexto(resposta.content);

      if (!respostaTexto) throw new Error("Assistente Vime não retornou uma resposta.");

      await assistenteConversaService.salvarMensagem(conversaRegistro.id, "assistant", respostaTexto);

      return {
        conversaId: conversaRegistro.id,
        titulo: conversaRegistro.titulo,
        texto: respostaTexto,
      };

    }

    const resultadosFerramenta = [];

    for (const chamada of chamadasFerramenta) {

      const resultado = await assistenteFerramentasService.executar(chamada.name, usuario, chamada.input);

      resultadosFerramenta.push({
        type: "tool_result",
        tool_use_id: chamada.id,
        content: JSON.stringify(resultado),
      });

    }

    mensagensModelo.push({ role: "user", content: resultadosFerramenta });

  }

  throw new Error("Assistente Vime não conseguiu concluir a resposta (muitas consultas em sequência). Tente reformular a pergunta.");

}

async function responderChat(usuario, { conversaId, mensagem } = {}) {

  const texto = typeof mensagem === "string" ? mensagem.trim() : "";

  if (!texto) throw new Error("Mensagem vazia.");

  const conversaRegistro = await assistenteConversaService.obterOuCriarConversa(usuario, conversaId, texto);

  return executarConversa(usuario, conversaRegistro, texto);

}

// Mesmo assistente, mesmas ferramentas, só que puxado pelo WhatsApp em
// vez da tela /assistente -- ver whatsappService.webhook (checa se o
// número é de um Usuario ativo ANTES de cair no fluxo de inquilino).
// Uma thread fixa por usuário (ver obterConversaWhatsapp), sem opção
// de trocar/apagar conversa por lá.
async function responderChatWhatsapp(usuario, mensagem) {

  const texto = typeof mensagem === "string" ? mensagem.trim() : "";

  if (!texto) return null;

  const conversaRegistro = await assistenteConversaService.obterConversaWhatsapp(usuario);

  const resultado = await executarConversa(usuario, conversaRegistro, texto);

  // Mensagem de texto livre da Meta tem limite de ~4096 caracteres --
  // corta com aviso em vez de deixar o envio falhar calado.
  const LIMITE_WHATSAPP = 4000;

  if (resultado.texto.length > LIMITE_WHATSAPP) {
    return `${resultado.texto.slice(0, LIMITE_WHATSAPP)}\n\n[resposta cortada -- pergunte de novo pedindo só a parte que faltou, ou use a tela /assistente pra ver tudo]`;
  }

  return resultado.texto;

}

module.exports = { responderChat, responderChatWhatsapp };
