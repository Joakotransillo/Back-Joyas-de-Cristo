const express = require('express');
const { requireAuth, requireRole } = require('../middlewares/authMiddleware');
const { obtenerMiClase, evaluarRequisitos } = require('../controllers/consejeroController');

const router = express.Router();

router.get('/mi-clase', requireAuth, requireRole('CONSEJERO'), obtenerMiClase);
router.post('/evaluar', requireAuth, requireRole('CONSEJERO'), evaluarRequisitos);

module.exports = router;
