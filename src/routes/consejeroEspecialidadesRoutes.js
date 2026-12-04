const express = require('express');
const { requireAuth, requireRole } = require('../middlewares/authMiddleware');
const {
  obtenerEspecialidadEnUnidad,
  evaluarEspecialidad,
  quitarEspecialidad
} = require('../controllers/consejeroEspecialidadesController');

const router = express.Router();
const soloConsejero = [requireAuth, requireRole('CONSEJERO')];

// Se monta en /api/consejero. /evaluar va antes que /:id para que no lo tome como id.
router.post('/especialidades/evaluar', ...soloConsejero, evaluarEspecialidad);
router.get('/especialidades/:id', ...soloConsejero, obtenerEspecialidadEnUnidad);
router.delete('/especialidades/:id/conquistadores/:conquistadorId', ...soloConsejero, quitarEspecialidad);

module.exports = router;
