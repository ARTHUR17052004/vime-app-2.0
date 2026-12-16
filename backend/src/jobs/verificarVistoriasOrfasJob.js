const prisma = require("../config/prisma");
const { gerarVistoriaDeEntrega, cancelarVistoriaDeEntrega } = require("../utils/kitnetOcupacao");

/*
  Rede de segurança pra "Vistoria de entrega" ficar sempre coerente com
  o status de verdade da kitnet -- o gatilho síncrono (extensão do
  Prisma Client em config/prisma.js, só no prisma.kitnet.update) cobre o
  caminho normal, mas qualquer mudança de status que não passe por ali
  (edição direta no banco, script de correção, etc.) deixa a vistoria
  órfã presa aberta pra sempre -- bug relatado de novo em 27/11/2026
  (3 kitnets já ocupadas de novo ainda com "Vistoria de entrega" aberta,
  e uma kitnet vazia há 21 dias sem vistoria nenhuma). Roda de hora em
  hora (ver jobs/index.js), reconciliando os dois lados:
  1) Vistoria de entrega aberta cuja kitnet não está mais DISPONIVEL ->
     cancela (mesma função usada pelo gatilho síncrono).
  2) Toda kitnet DISPONIVEL passa por gerarVistoriaDeEntrega, que só
     cria se essa vacância ainda não tiver NENHUMA vistoria de entrega
     (aberta ou já Realizada) -- chamar de novo é sempre seguro. Até
     16/12/2026 esse passo só chamava quem não tinha vistoria ABERTA,
     o que gerava uma nova toda hora pra kitnet que já tinha sido
     inspecionada (Realizada) e continuava vazia só esperando inquilino
     -- ver o comentário em kitnetOcupacao.js.
*/
module.exports = async () => {

  console.log("[JOB] Verificando vistorias de entrega órfãs...");

  const abertasComKitnetOcupada = await prisma.vistoria.findMany({
    where: {
      categoria: "Entrega de kitnet vazia",
      status: { notIn: ["REALIZADA", "CANCELADA"] },
      kitnet: { status: { not: "DISPONIVEL" } },
    },
    select: { kitnetId: true },
  });

  const kitnetIdsParaCancelar = [...new Set(abertasComKitnetOcupada.map((v) => v.kitnetId))];

  for (const kitnetId of kitnetIdsParaCancelar) {
    await cancelarVistoriaDeEntrega(kitnetId);
  }

  // Chama gerarVistoriaDeEntrega pra TODA kitnet vazia, sem filtrar
  // "sem vistoria aberta" aqui -- esse filtro (por status) é exatamente
  // o bug encontrado em 16/12/2026: uma kitnet com a vistoria de entrega
  // já REALIZADA, mas ainda vazia esperando inquilino, batia nesse
  // "none" (nenhuma ABERTA) e ganhava outra vistoria nova a cada rodada
  // dessa hora em hora, pra sempre. gerarVistoriaDeEntrega já tem sua
  // própria checagem "já existe pra essa vacância?" (sem filtrar
  // status, ver kitnetOcupacao.js) -- é ali que a decisão de verdade
  // mora agora, essa função só repassa.
  const todasVazias = await prisma.kitnet.findMany({
    where: { status: "DISPONIVEL" },
    select: { id: true },
  });

  let geradas = 0;

  for (const kitnet of todasVazias) {
    if (await gerarVistoriaDeEntrega(kitnet.id)) geradas++;
  }

  console.log(
    `[JOB] Vistorias órfãs: ${kitnetIdsParaCancelar.length} canceladas (kitnet já ocupada de novo), ${geradas} geradas (kitnet vazia sem vistoria nenhuma pra essa vacância).`
  );

  return { canceladas: kitnetIdsParaCancelar.length, geradas };

};
