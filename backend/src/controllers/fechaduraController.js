const prisma = require("../config/prisma");
const tuyaFechaduraService = require("../services/tuyaFechaduraService");

// Mesmo padrão de energiaService.statusPorKitnetId -- nunca derruba a
// chamada por causa da fechadura offline/sem resposta, devolve o erro
// só dela (base com os dados da kitnet continua voltando normal).
const statusDaKitnet = async (req, res) => {

  const kitnet = await prisma.kitnet.findUnique({
    where: { id: req.params.kitnetId },
    include: { unidade: true },
  });

  if (!kitnet) {
    return res.status(404).json({ success: false, message: "Kitnet não encontrada." });
  }

  const base = {
    id: kitnet.id,
    nome: kitnet.nome || `Kitnet ${kitnet.numero}`,
    numero: kitnet.numero,
    unidadeId: kitnet.unidadeId,
    unidadeNome: kitnet.unidade?.nome || null,
    fechaduraDeviceId: kitnet.fechaduraDeviceId,
  };

  if (!kitnet.fechaduraDeviceId) {
    return res.status(200).json({ success: true, data: { ...base, conectado: false } });
  }

  try {

    const leitura = await tuyaFechaduraService.obterStatus(kitnet.fechaduraDeviceId);

    return res.status(200).json({
      success: true,
      data: { ...base, conectado: true, online: true, ...leitura },
    });

  } catch (erro) {

    return res.status(200).json({
      success: true,
      data: { ...base, conectado: true, online: false, erro: erro.message },
    });

  }

};

// Lista só as kitnets que JÁ TÊM fechadura conectada (device ID
// preenchido) -- diferente da Rede de Energia (que lista TODAS as
// kitnets, inclusive sem disjuntor): aqui é um inventário de
// fechaduras mesmo, pedido do usuário em 09/12/2026 ("área de
// fechaduras" com cards de Total/Online/Offline/Bateria baixa --
// contagens que só fazem sentido pra quem já tem o aparelho).
const listarRede = async (req, res) => {

  const kitnets = await prisma.kitnet.findMany({
    where: { fechaduraDeviceId: { not: null } },
    include: {
      unidade: true,
      inquilinos: { where: { ativo: true }, orderBy: { createdAt: "desc" }, take: 1 },
    },
    orderBy: [{ unidade: { nome: "asc" } }, { numero: "asc" }],
  });

  const dados = await Promise.all(
    kitnets.map(async (kitnet) => {

      const base = {
        id: kitnet.id,
        nome: kitnet.nome || `Kitnet ${kitnet.numero}`,
        numero: kitnet.numero,
        unidadeId: kitnet.unidadeId,
        unidadeNome: kitnet.unidade?.nome || null,
        inquilinoNome: kitnet.inquilinos?.[0]?.nome || null,
        fechaduraDeviceId: kitnet.fechaduraDeviceId,
      };

      try {

        const leitura = await tuyaFechaduraService.obterStatus(kitnet.fechaduraDeviceId);
        return { ...base, online: true, ...leitura };

      } catch (erro) {

        return { ...base, online: false, erro: erro.message };

      }

    })
  );

  return res.status(200).json({ success: true, data: dados });

};

const info = async (req, res) => {

  const dados = await tuyaFechaduraService.obterInfo(req.params.deviceId);

  return res.status(200).json({ success: true, data: dados });

};

const status = async (req, res) => {

  const dados = await tuyaFechaduraService.obterStatus(req.params.deviceId);

  return res.status(200).json({ success: true, data: dados });

};

const trancar = async (req, res) => {

  await tuyaFechaduraService.trancar(req.params.deviceId);

  return res.status(200).json({ success: true, message: "Fechadura trancada." });

};

const destrancar = async (req, res) => {

  // Senha/permissão já conferidas pelo exigirConfirmacaoDestrancarFechadura
  // (permissaoMiddleware) antes de chegar aqui.
  await tuyaFechaduraService.destrancar(req.params.deviceId);

  return res.status(200).json({ success: true, message: "Fechadura destrancada." });

};

// Tuya não marca credenciais como "senha/digital do admin que instalou
// a fechadura" -- só a VIME sabe disso (ver FechaduraCredencial no
// schema). Carrega os flags salvos e devolve num Map fácil de cruzar
// com a lista vinda da Tuya.
const CODIGO_LOG_PARA_TIPO = {
  unlock_fingerprint: "fingerprint",
  unlock_password: "password",
  unlock_card: "card",
};

const carregarFlagsAdmin = async (deviceId) => {

  const flags = await prisma.fechaduraCredencial.findMany({ where: { deviceId } });

  // Chave só por tipo:unlockSn (sem userId) -- o userId de senha não é
  // estável na Tuya (ver descoberta em tuyaFechaduraService.listarCredenciais),
  // então ler o flag batendo também no userId faria o mesmo ehAdmin/
  // bloqueado "sumir" quando o userId mudar de um load pro outro.
  const mapa = new Map();
  for (const flag of flags) {
    mapa.set(`${flag.tipo}:${flag.unlockSn}`, flag);
  }

  return mapa;

};

// Junta a lista "de verdade" (gerenciável, vinda de listarCredenciais)
// com nomes vistos SÓ no histórico de acessos (digitais cadastradas
// direto no leitor físico, sem nunca virar um "usuário" da Tuya --
// sem user_id de verdade, não dá pra excluir por aqui, só informar que
// existem). Marca ehAdmin usando o flag salvo no banco (ver
// marcarAdmin) -- por padrão nada é admin até o usuário marcar.
const credenciais = async (req, res) => {

  const deviceId = req.params.deviceId;

  const [reais, acessos, flags] = await Promise.all([
    tuyaFechaduraService.listarCredenciais(deviceId),
    tuyaFechaduraService.listarAcessos(deviceId, { dias: 90 }),
    carregarFlagsAdmin(deviceId),
  ]);

  const dados = reais.map((credencial) => {
    const flag = flags.get(`${credencial.tipo}:${credencial.unlockSn}`);
    return {
      ...credencial,
      // gerenciavel já vem calculado do service (ver opmodeEstaAtivo em
      // tuyaFechaduraService) -- um user_id "de verdade" no histórico
      // NÃO garante que a Tuya ainda rastreia essa credencial específica.
      ehAdmin: flag?.ehAdmin || false,
      bloqueado: flag?.bloqueado || false,
    };
  });

  const jaListados = new Set(dados.map((c) => `${c.tipo}:${c.nome}`));

  for (const evento of acessos) {

    if (evento.gerenciavel || !evento.nome) continue;

    const tipo = CODIGO_LOG_PARA_TIPO[evento.metodo];
    if (!tipo) continue;

    const chave = `${tipo}:${evento.nome}`;
    if (jaListados.has(chave)) continue;
    jaListados.add(chave);

    dados.push({
      tipo,
      nome: evento.nome,
      unlockSn: null,
      userId: null,
      userType: null,
      nomeUsuario: null,
      admin: false,
      ehAdmin: false,
      bloqueado: false,
      gerenciavel: false,
    });

  }

  return res.status(200).json({ success: true, data: dados });

};

// A Tuya só rastreia "ao vivo" algumas credenciais por fechadura (ver
// comentário em tuyaFechaduraService.listarCredenciais) -- a tela já
// esconde excluir/bloquear pra quem não tá nesse estado, mas isso é
// defesa de verdade pra corrida (ex.: a credencial saiu do radar da
// Tuya entre a tela carregar e o clique) em vez do erro cru dela.
const mensagemAmigavelTuya = (erro) => {

  if (/door lock record does not exist/i.test(erro.message)) {
    return "Essa credencial não está mais rastreada pela nuvem da Tuya (comum em digitais/senhas cadastradas direto no teclado) -- não dá pra excluir/bloquear por aqui, só indo até o teclado/leitor físico.";
  }

  return erro.message;

};

const excluirCredencial = async (req, res) => {

  // Senha/permissão já conferidas pelo exigirConfirmacaoExcluirCredencialFechadura.
  const { userId, tipo, unlockSn } = req.body;

  try {

    await tuyaFechaduraService.excluirCredencial(req.params.deviceId, { userId, tipo, unlockSn });

  } catch (erro) {

    return res.status(409).json({ success: false, message: mensagemAmigavelTuya(erro) });

  }

  await prisma.fechaduraCredencial.deleteMany({
    where: { deviceId: req.params.deviceId, tipo, userId, unlockSn },
  });

  return res.status(200).json({ success: true, message: "Credencial excluída." });

};

// Marca/desmarca uma credencial como "essa é a senha/digital do
// administrador" -- só esconde da aba Usuários (pedido do usuário em
// 09/12/2026: "só que essa é a senha adm, eu quero as digitais e
// acesso de usuario, não de adm"), não mexe em nada na Tuya.
//
// NOTA: a chave única do FechaduraCredencial ainda inclui userId, mas
// a LEITURA (carregarFlagsAdmin) já ignora ele -- userId de senha não
// é estável (ver listarCredenciais). Isso significa que se o userId
// "sorteado" mudar entre uma listagem e outra, o próximo marcar/
// ativar grava uma linha NOVA (userId diferente) em vez de atualizar
// a antiga -- a leitura ainda funciona (pega por tipo:unlockSn), só
// fica uma linha órfã no banco de vez em quando. Aceitável por ora;
// resolver de vez exigiria tirar userId da chave única (migração).
const marcarAdmin = async (req, res) => {

  const { userId, tipo, unlockSn, ehAdmin } = req.body;

  await prisma.fechaduraCredencial.upsert({
    where: {
      deviceId_tipo_userId_unlockSn: {
        deviceId: req.params.deviceId,
        tipo,
        userId,
        unlockSn,
      },
    },
    update: { ehAdmin: !!ehAdmin },
    create: { deviceId: req.params.deviceId, tipo, userId, unlockSn, ehAdmin: !!ehAdmin },
  });

  return res.status(200).json({ success: true });

};

const acessos = async (req, res) => {

  const dados = await tuyaFechaduraService.listarAcessos(req.params.deviceId, {
    dias: req.query.dias ? Number(req.query.dias) : undefined,
  });

  return res.status(200).json({ success: true, data: dados });

};

// Ativar/desativar o acesso de um usuário -- testado ao vivo em
// 10/12/2026 (ver tuyaFechaduraService.js): a Tuya NÃO tem nenhum
// mecanismo real de bloquear/congelar credencial nesse modelo de
// fechadura (confirmado duas vezes, inclusive contra o Dedo10 do
// próprio admin). Por isso isso aqui é PURA ANOTAÇÃO no banco --
// "desativar" é só o sistema registrando que aquele acesso não deveria
// mais valer (lembrete pra ir tirar fisicamente a senha/digital no
// teclado); "ativar" é o sistema registrando que o acesso foi
// renovado/liberado (depois de já ter cadastrado uma nova senha/
// digital no teclado físico). Nenhum dos dois sentidos chama a Tuya.
// "Ativar" exige senha de confirmação (dá acesso de verdade pra
// alguém) -- ver exigirConfirmacaoAtivarCredencialFechadura.
const alterarStatusAcesso = async (req, res) => {

  const { userId, tipo, unlockSn, bloqueado } = req.body;
  const deviceId = req.params.deviceId;

  await prisma.fechaduraCredencial.upsert({
    where: { deviceId_tipo_userId_unlockSn: { deviceId, tipo, userId, unlockSn } },
    update: { bloqueado: !!bloqueado },
    create: { deviceId, tipo, userId, unlockSn, bloqueado: !!bloqueado },
  });

  return res.status(200).json({
    success: true,
    message: bloqueado ? "Acesso marcado como inativo." : "Acesso marcado como ativo.",
  });

};

module.exports = {
  listarRede,
  statusDaKitnet,
  info,
  status,
  trancar,
  destrancar,
  credenciais,
  excluirCredencial,
  marcarAdmin,
  acessos,
  alterarStatusAcesso,
};
