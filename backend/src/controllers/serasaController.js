const serasaService = require('../services/serasaService');

const obterConfiguracao = async (req, res) => {

  try {

    const configuracao = await serasaService.obterConfiguracao();

    return res.json({ success: true, data: configuracao });

  } catch (error) {

    console.error('Erro ao buscar configuração do Serasa:', error);

    return res.status(500).json({
      success: false,
      message: 'Erro ao carregar a configuração do Serasa.',
    });

  }

};

const atualizarConfiguracao = async (req, res) => {

  try {

    const configuracao = await serasaService.atualizarConfiguracao(req.body);

    return res.json({
      success: true,
      message: 'Configuração do Serasa atualizada.',
      data: configuracao,
    });

  } catch (error) {

    console.error('Erro ao atualizar configuração do Serasa:', error);

    return res.status(400).json({
      success: false,
      message: error.message || 'Erro ao atualizar a configuração do Serasa.',
    });

  }

};

const historico = async (req, res) => {

  try {

    const receitas = await serasaService.historico(req.usuario);

    return res.json({ success: true, data: receitas });

  } catch (error) {

    console.error('Erro ao listar histórico do Serasa:', error);

    return res.status(500).json({
      success: false,
      message: 'Erro ao carregar o histórico de negativação.',
    });

  }

};

const candidatos = async (req, res) => {

  try {

    const receitas = await serasaService.candidatos(req.usuario);

    return res.json({ success: true, data: receitas });

  } catch (error) {

    console.error('Erro ao listar candidatos ao Serasa:', error);

    return res.status(500).json({
      success: false,
      message: 'Erro ao carregar os candidatos ao Serasa.',
    });

  }

};

module.exports = {
  obterConfiguracao,
  atualizarConfiguracao,
  historico,
  candidatos,
};
