const express = require('express');
const { requireAuth, requireRole } = require('../middlewares/authMiddleware');
const { obtenerPuntos } = require('../controllers/puntosController');

const router = express.Router();

// Lo ven todos: dirección y consejeros, el ranking completo; cada conquistador, lo suyo y el de unidades.
router.get('/', requireAuth, requireRole('DIRECTOR', 'CONSEJERO', 'CONQUISTADOR'), obtenerPuntos);

module.exports = router;
