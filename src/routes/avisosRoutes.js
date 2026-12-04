const express = require('express');
const { requireAuth, requireRole } = require('../middlewares/authMiddleware');
const { listarAvisos, publicarAviso, borrarAviso } = require('../controllers/avisosController');

const router = express.Router();
const soloConsejero = [requireAuth, requireRole('CONSEJERO')];

// Se monta en /api/consejero: el tablón de avisos de su unidad.
router.get('/anuncios', ...soloConsejero, listarAvisos);
router.post('/anuncios', ...soloConsejero, publicarAviso);
router.delete('/anuncios/:id', ...soloConsejero, borrarAviso);

module.exports = router;
