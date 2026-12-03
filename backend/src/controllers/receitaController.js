const receitaService = require('../services/receitaService');

// Usuário restrito a um locador não pode mexer numa receita de fora
// da sua área só porque descobriu o id (a listagem já não mostra, mas
// a rota em si não sabia disso até aqui).
const foraDoEscopo = async (req) => {

  if (!req.usuario?.locadorId) return false;

  const receita = await receitaService.buscarPorId(req.params.id, req.usuario);

  return !receita;

};

const listar = async (req, res) => {

  try {

    const receitas = await receitaService.listar(req.usuario);

    return res.json({
      success: true,
      data: receitas
    });

  } catch (error) {

    // Sem isso, uma falha aqui (ex.: soluço de conexão com o banco)
    // nunca virava resposta nenhuma -- o front só via a requisição
    // falhar e mostrava a tela de Financeiro com tudo zerado, sem
    // nenhum aviso de erro (foi o que aconteceu em 10/11/2026).
    console.error("Erro ao listar receitas:", error);

    return res.status(500).json({
      success: false,
      message: "Erro ao carregar receitas. Tente recarregar a página."
    });

  }

};

const buscarPorId = async (req, res) => {

  const receita = await receitaService.buscarPorId(req.params.id, req.usuario);

  if (!receita) {
    return res.status(404).json({
      success: false,
      message: 'Receita não encontrada.'
    });
  }

  return res.json({
    success: true,
    data: receita
  });

};

const historico = async (req, res) => {

  const registros = await receitaService.historico(req.params.id, req.usuario);

  if (!registros) {
    return res.status(404).json({
      success: false,
      message: 'Receita não encontrada.'
    });
  }

  return res.json({
    success: true,
    data: registros
  });

};

const taxaBoleto = async (req, res) => {

  const dados = await receitaService.previsaoTaxaBoleto({
    inquilinoId: req.query.inquilinoId || null,
    contratoId: req.query.contratoId || null,
  });

  return res.json({
    success: true,
    data: dados
  });

};

const criar = async (req, res) => {

  const receita = await receitaService.criar(req.body, req.usuario);

  return res.status(201).json({
    success: true,
    data: receita
  });

};

const atualizar = async (req, res) => {

  if (await foraDoEscopo(req)) {
    return res.status(404).json({
      success: false,
      message: 'Receita não encontrada.'
    });
  }

  const receita = await receitaService.atualizar(
    req.params.id,
    req.body,
    req.usuario
  );

  return res.json({
    success: true,
    data: receita
  });

};

const remover = async (req, res) => {

  if (await foraDoEscopo(req)) {
    return res.status(404).json({
      success: false,
      message: 'Receita não encontrada.'
    });
  }

  const removida = await receitaService.remover(req.params.id, req.usuario, req.body?.motivoExclusao);

  const banco = removida.cancelamentoBanco;

  return res.json({
    success: true,
    message:
      banco?.tentou && !banco.success
        ? `Receita removida aqui no VIME, mas o banco não cancelou: ${banco.mensagem}`
        : 'Receita removida com sucesso.',
    cancelamentoBanco: banco,
  });

};

const classificarInadimplencia = async (req, res) => {

  if (await foraDoEscopo(req)) {
    return res.status(404).json({
      success: false,
      message: 'Receita não encontrada.'
    });
  }

  try {

    const atualizada = await receitaService.classificarInadimplencia(
      req.params.id,
      {
        motivoInadimplencia: req.body.motivoInadimplencia,
        observacaoInadimplencia: req.body.observacaoInadimplencia,
      },
      req.usuario
    );

    return res.json({
      success: true,
      message: 'Receita classificada com sucesso.',
      data: atualizada,
    });

  } catch (error) {

    return res.status(400).json({
      success: false,
      message: error.message || 'Erro ao classificar a receita.',
    });

  }

};

const enviarSerasa = async (req, res) => {

  if (await foraDoEscopo(req)) {
    return res.status(404).json({
      success: false,
      message: 'Receita não encontrada.'
    });
  }

  try {

    const atualizada = await receitaService.enviarSerasa(
      req.params.id,
      { motivoSerasa: req.body.motivoSerasa, taxaServicoSerasa: req.body.taxaServicoSerasa },
      req.usuario
    );

    return res.json({
      success: true,
      message: 'Receita enviada ao Serasa.',
      data: atualizada,
    });

  } catch (error) {

    return res.status(400).json({
      success: false,
      message: error.message || 'Erro ao enviar ao Serasa.',
    });

  }

};

const removerSerasa = async (req, res) => {

  if (await foraDoEscopo(req)) {
    return res.status(404).json({
      success: false,
      message: 'Receita não encontrada.'
    });
  }

  try {

    const atualizada = await receitaService.removerSerasa(req.params.id, req.usuario);

    return res.json({
      success: true,
      message: 'Receita removida do Serasa.',
      data: atualizada,
    });

  } catch (error) {

    return res.status(400).json({
      success: false,
      message: error.message || 'Erro ao remover do Serasa.',
    });

  }

};

module.exports = {
  listar,
  buscarPorId,
  historico,
  taxaBoleto,
  criar,
  atualizar,
  remover,
  classificarInadimplencia,
  enviarSerasa,
  removerSerasa
};