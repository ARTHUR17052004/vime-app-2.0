const agendaService = require("../services/agendaService");

const eventos = async (req, res) => {
  try {

    const mapa = await agendaService.eventosDoPeriodo(req.usuario, {
      inicio: req.query.inicio,
      fim: req.query.fim,
    });

    return res.status(200).json({ success: true, data: mapa });

  } catch (error) {

    return res.status(500).json({ success: false, message: error.message });

  }
};

const listarNotas = async (req, res) => {
  try {

    const notas = await agendaService.listarNotas({
      inicio: req.query.inicio,
      fim: req.query.fim,
    }, req.usuario);

    return res.status(200).json({ success: true, data: notas });

  } catch (error) {

    return res.status(500).json({ success: false, message: error.message });

  }
};

const criarNota = async (req, res) => {
  try {

    if (!req.body?.data || !req.body?.texto?.trim()) {
      return res.status(400).json({ success: false, message: "Informe a data e o texto da anotação." });
    }

    const nota = await agendaService.criarNota(req.body, req.usuario);

    return res.status(201).json({ success: true, data: nota });

  } catch (error) {

    return res.status(500).json({ success: false, message: error.message });

  }
};

const atualizarNota = async (req, res) => {
  try {

    if (!req.body?.texto?.trim()) {
      return res.status(400).json({ success: false, message: "Informe o texto da anotação." });
    }

    const nota = await agendaService.atualizarNota(req.params.id, req.body, req.usuario);

    return res.status(200).json({ success: true, data: nota });

  } catch (error) {

    return res.status(500).json({ success: false, message: error.message });

  }
};

const excluirNota = async (req, res) => {
  try {

    await agendaService.excluirNota(req.params.id, req.usuario);

    return res.status(200).json({ success: true });

  } catch (error) {

    return res.status(500).json({ success: false, message: error.message });

  }
};

module.exports = { eventos, listarNotas, criarNota, atualizarNota, excluirNota };
