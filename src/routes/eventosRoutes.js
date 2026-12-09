const express = require('express');
const { requireAuth, requireRole } = require('../middlewares/authMiddleware');
const { listarEventos, crearEvento, editarEvento, borrarEvento, requireCargarEventos } = require('../controllers/eventosController');

const router = express.Router();

// El calendario del club lo ven consejeros y dirección. Los carga el secretario
// (la dirección, solo mientras no haya secretario).
const cargarEventos = [requireAuth, requireCargarEventos];
router.get('/', requireAuth, requireRole('DIRECTOR', 'CONSEJERO'), listarEventos);
router.post('/', ...cargarEventos, crearEvento);
router.patch('/:id', ...cargarEventos, editarEvento);
router.delete('/:id', ...cargarEventos, borrarEvento);

module.exports = router;
