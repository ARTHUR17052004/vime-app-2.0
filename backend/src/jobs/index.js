const cron = require("node-cron");

const verificarVencimentos = require("./verificarVencimentosJob");
const verificarContratos = require("./verificarContratosJob");
const verificarCobrancas = require("./verificarCobrancasJob");
const verificarNotificacoes = require("./verificarNotificacoesJob");
const gerarCobrancasRecorrentes = require("./gerarCobrancasRecorrentesJob");
const gerarRecorrenciaReceitas = require("./gerarRecorrenciaReceitasJob");
const lembreteVencimento = require("./lembreteVencimentoJob");
const notificarVencimentoContrato = require("./notificarVencimentoContratoJob");
const cobrancaVencidaWhatsapp = require("./cobrancaVencidaWhatsappJob");
const verificarKitnetsVazias = require("./verificarKitnetsVaziasJob");
const verificarSolicitacoesAtrasadas = require("./verificarSolicitacoesAtrasadasJob");
const verificarVistoriasAtrasadas = require("./verificarVistoriasAtrasadasJob");
const atualizarStatusVistorias = require("./atualizarStatusVistoriasJob");
const lembrarVistoriasPendentes = require("./lembrarVistoriasPendentesJob");
const fecharChamadosResolvidos = require("./fecharChamadosResolvidosJob");
const snapshotOcupacao = require("./snapshotOcupacaoJob");
const verificarBoletosBB = require("./verificarBoletosBBJob");
const verificarAsaas = require("./verificarAsaasJob");
const verificarEfi = require("./verificarEfiJob");
const verificarAtrasoCorte = require("./verificarAtrasoCorteJob");
const verificarFecharPortaCorte = require("./verificarFecharPortaCorteJob");
const verificarEscalonamentoCorte = require("./verificarEscalonamentoCorteJob");
const verificarCobrancaNaoEnviada = require("./verificarCobrancaNaoEnviadaJob");
const dispararReceitasBanco = require("./dispararReceitasBancoJob");
const avisoDisparoReceitas = require("./avisoDisparoReceitasJob");
const enviarRelatoriosAgendados = require("./enviarRelatoriosAgendadosJob");
const verificarVistoriasOrfas = require("./verificarVistoriasOrfasJob");
const verificarExcedenteEnergia = require("./verificarExcedenteEnergiaJob");
const verificarClicksignPendentes = require("./verificarClicksignPendentesJob");

// Todo cron.schedule abaixo passa isso como 3º argumento -- processo
// inteiro roda em TZ=UTC agora (ver server.js, bug do Prisma com
// "timestamp without time zone"), mas os horários aqui (ex.: "8h",
// "20") sempre quiseram dizer hora de Brasília, nunca UTC. Sem isso,
// o lote diário das 8h passaria a disparar 5h da manhã.
const FUSO = { timezone: "America/Sao_Paulo" };

// Roda uma etapa do lote isolada das outras -- se uma travar/lançar
// erro, loga e segue pra próxima em vez de derrubar o resto do lote
// inteiro (antes, um erro em qualquer uma das ~15 chamadas em sequência
// abaixo impedia todas as seguintes de rodar naquele dia -- risco real
// encontrado na varredura de 01/12/2026, nunca confirmado tendo
// acontecido de verdade, mas sem nenhuma proteção).
const executarEtapa = async (nome, fn) => {
  try {
    await fn();
  } catch (erro) {
    console.error(`[JOBS] Etapa "${nome}" falhou, seguindo pras próximas:`, erro);
  }
};

const iniciarJobs = () => {

  // Status (Programada -> Pendente -> Atrasada) depende de estar perto
  // ou ter passado do prazo na hora certa -- de hora em hora é fino o
  // bastante pra uma janela de 72h, sem precisar rodar o resto dos jobs
  // (notificações, cobranças...) nesse ritmo também. Fechar chamado
  // resolvido há 24h é a mesma ideia (24h é uma janela fina, uma vez
  // por dia deixaria passar de 24h até 48h).
  cron.schedule("0 * * * *", atualizarStatusVistorias, FUSO);
  cron.schedule("0 * * * *", fecharChamadosResolvidos, FUSO);

  // Rede de segurança da "Vistoria de entrega" -- o gatilho síncrono
  // (config/prisma.js) cobre o caminho normal, mas qualquer mudança de
  // status de kitnet fora dele (script de correção, edição direta no
  // banco) deixa a vistoria órfã presa aberta pra sempre, ou uma kitnet
  // vazia sem vistoria nenhuma. Bug recorrente em 27/11/2026 -- ver
  // verificarVistoriasOrfasJob.js.
  cron.schedule("0 * * * *", verificarVistoriasOrfas, FUSO);

  // Mesma lógica das duas de cima (janela fina de 72h, não pode
  // esperar o lote diário das 8h) -- ver verificarAtrasoCorteJob.js.
  cron.schedule("0 * * * *", verificarAtrasoCorte, FUSO);

  // Segundo estágio da mesma escalada -- ver verificarFecharPortaCorteJob.js.
  cron.schedule("0 * * * *", verificarFecharPortaCorte, FUSO);

  // Terceiro (e último) estágio -- ver verificarEscalonamentoCorteJob.js.
  cron.schedule("0 * * * *", verificarEscalonamentoCorte, FUSO);

  // Não espera o lote diário das 8h -- quem pergunta "foi pago?" quer
  // saber na hora, não no dia seguinte. O webhook do BB existe mas
  // nunca foi confirmado ao vivo, então isso é o que garante de verdade
  // que o sistema reconhece o pagamento sem depender dele disparar certo.
  cron.schedule("*/15 * * * *", verificarBoletosBB, FUSO);

  // Mesmo motivo do job do BB acima: a Asaas também tem webhook, mas ele
  // às vezes some sozinho (a Asaas pausa um webhook depois de falhas
  // repetidas de entrega, sem avisar ninguém) -- isso já fez o sistema
  // cobrar gente que já tinha pago (ver verificarAsaasJob.js).
  cron.schedule("*/15 * * * *", verificarAsaas, FUSO);

  // A EFI nem webhook tem configurado ainda -- sem isso, uma cobrança
  // paga na EFI nunca seria reconhecida sozinha (ver verificarEfiJob.js).
  cron.schedule("*/15 * * * *", verificarEfi, FUSO);

  // Mesmo motivo dos 3 jobs de pagamento acima: contrato enviado pra
  // assinatura (Clicksign) só vira ATIVO sozinho via webhook, e não dá
  // pra confirmar ao vivo que o webhook entrega certo pra todo evento
  // (pedido do usuário em 10/12/2026, depois de uma dúvida real sobre o
  // formato do aviso) -- ver verificarClicksignPendentesJob.js.
  cron.schedule("*/15 * * * *", verificarClicksignPendentes, FUSO);

  // Envio agendado de relatório -- o usuário escolhe a hora exata que
  // quer receber, não pode esperar o lote diário das 8h (ver
  // enviarRelatoriosAgendadosJob.js).
  cron.schedule("*/15 * * * *", enviarRelatoriosAgendados, FUSO);

  // Emissão mensal de Aluguel: dia 20 só CRIA a receita do mês seguinte
  // (Pendente, sem enviar ao banco) -- dá a janela de ~10 dias pra
  // equipe revisar antes do disparo de verdade. Ver
  // gerarCobrancasRecorrentesJob.js / dispararReceitasBancoJob.js.
  // Roda 1h antes do lote diário das 8h (nunca ao mesmo tempo) só pra
  // nunca correr em paralelo com ele -- sem depender de nenhum dos dois
  // de verdade.
  //
  // Repete todo dia de 20 a 30 (não só uma vez no dia 20) -- pedido do
  // usuário em 27/11/2026: a regra original só rodava no dia 20, e um
  // contrato cujo aluguel do mês corrente só foi pago DEPOIS do dia 20
  // (bem comum) nunca mais tinha a cobrança seguinte gerada até o
  // próximo ciclo inteiro, mesmo já pago -- auditoria encontrou 38 de
  // 112 contratos ATIVO nessa situação. A checagem de "já existe"/
  // "ainda tem pendente" (gerarCobrancaParaContrato) já é idempotente,
  // então rodar de novo todo dia só pega quem ainda não tinha sido
  // gerado, nunca duplica.
  cron.schedule("0 7 20-30 * *", gerarCobrancasRecorrentes, FUSO);

  // Disparo automático ao banco: dia 01, depois da janela de revisão.
  //
  // Pedido do usuário em 30/11/2026 (ajustado de novo várias vezes em
  // 01/12/2026: 15h -> 16h -> 17h -> cancelado de hoje de vez, adiado
  // pra amanhã 02/12 às 11h, pra dar mais tempo de revisar o backlog de
  // receitas atrasadas gerado hoje): só o disparo de hoje (01/12/2026)
  // é cancelado, não o horário padrão dos próximos meses -- por isso
  // NÃO mexe no "0 7 1 * *" de verdade, só pula ele nessa data
  // específica. O disparo excepcional (amanhã, 11h) é um cron à parte
  // travado pra essa data exata -- não é "dia 02" todo mês, só
  // 02/12/2026 mesmo. Depois de amanhã isso não bate mais nunca, e o
  // disparo volta sozinho pro horário de sempre (7h, dia 01) sem
  // precisar lembrar de reverter nada.
  const DIA_DISPARO_ADIADO = "2026-12-01";
  const DIA_DISPARO_EXCEPCIONAL = "2026-12-02";
  const dataDeHojeEmSaoPaulo = () =>
    new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

  // PAUSADO a pedido do usuário em 02/12/2026: achou inquilino (TIAGO
  // CÓ) com a última receita Paga mas sem nenhuma Pendente aguardando
  // banco gerada pro mês seguinte -- sinal de que o backlog gerado em
  // 01/12 pode ter deixado gente de fora. Nenhum disparo automático
  // (nem o de todo dia 01, nem o excepcional de hoje 11h) acontece
  // enquanto isso não for investigado e corrigido -- o usuário vai
  // disparar na mão, pela ferramenta de disparo manual (ver
  // administracao/disparo-receitas), até sentir que está tudo
  // alinhado. Reative tirando esse `return` assim que o usuário pedir.
  const DISPARO_AUTOMATICO_PAUSADO = true;

  cron.schedule("0 7 1 * *", () => {
    if (DISPARO_AUTOMATICO_PAUSADO) return;
    if (dataDeHojeEmSaoPaulo() === DIA_DISPARO_ADIADO) return;
    return dispararReceitasBanco();
  }, FUSO);

  cron.schedule("0 11 2 * *", () => {
    if (DISPARO_AUTOMATICO_PAUSADO) return;
    if (dataDeHojeEmSaoPaulo() !== DIA_DISPARO_EXCEPCIONAL) return;
    return dispararReceitasBanco();
  }, FUSO);

  cron.schedule("0 8 * * *", async () => {

    console.log("========== JOBS ==========");

    await executarEtapa("gerarRecorrenciaReceitas", gerarRecorrenciaReceitas);

    await executarEtapa("verificarVencimentos", verificarVencimentos);

    // depois de virar PENDENTE -> ATRASADA acima, avisa o inquilino
    await executarEtapa("cobrancaVencidaWhatsapp", cobrancaVencidaWhatsapp);

    await executarEtapa("verificarContratos", verificarContratos);

    await executarEtapa("notificarVencimentoContrato", notificarVencimentoContrato);

    await executarEtapa("verificarCobrancas", verificarCobrancas);

    await executarEtapa("verificarNotificacoes", verificarNotificacoes);

    await executarEtapa("lembreteVencimento", lembreteVencimento);

    // Mesmo motivo/mesma janela do lembrete acima, mas pra equipe (não
    // pro inquilino): cobrança perto de vencer (ou já vencida) que
    // nunca foi enviada a banco nenhum -- ver verificarCobrancaNaoEnviadaJob.js.
    await executarEtapa("verificarCobrancaNaoEnviada", verificarCobrancaNaoEnviada);

    // Lembrete de 5 dias / 24h antes do disparo automático do dia 01
    // (ver dispararReceitasBancoJob.js) -- roda todo dia, só age nos
    // dois marcos certos.
    await executarEtapa("avisoDisparoReceitas", avisoDisparoReceitas);

    await executarEtapa("verificarKitnetsVazias", verificarKitnetsVazias);

    await executarEtapa("verificarSolicitacoesAtrasadas", verificarSolicitacoesAtrasadas);

    await executarEtapa("lembrarVistoriasPendentes", lembrarVistoriasPendentes);

    await executarEtapa("verificarVistoriasAtrasadas", verificarVistoriasAtrasadas);

    // Rede de Energia -- gera sozinha a receita "Excedente" de quem já
    // passou do limite de kWh combinado (pedido do usuário em
    // 03/12/2026). Nunca corta energia sozinho, isso continua com a
    // vistoria de corte (verificarAtrasoCorte e cia, de hora em hora).
    await executarEtapa("verificarExcedenteEnergia", verificarExcedenteEnergia);

    await executarEtapa("snapshotOcupacao", snapshotOcupacao);

    console.log("==========================");

  }, FUSO);

};

module.exports = iniciarJobs;