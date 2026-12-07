const express = require('express');
const { requireAuth, requireRole } = require('../middlewares/authMiddleware');
const { listarEventos } = require('../controllers/eventosController');

const router = express.Router();

// El calendario del club lo ven consejeros y dirección. Los carga la dirección (ver directorRoutes).
router.get('/', requireAuth, requireRole('DIRECTOR', 'CONSEJERO'), listarEventos);

module.exports = router;
