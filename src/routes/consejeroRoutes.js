const express = require('express');
const { requireAuth, requireRole } = require('../middlewares/authMiddleware');
const { obtenerMiClase, evaluarRequisitos } = require('../controllers/consejeroController');
const { restablecerPorConsejero } = require('../controllers/contrasenaController');
const { resumenDeMiClase } = require('../controllers/asistenciaController');

const router = express.Router();

router.get('/mi-clase', requireAuth, requireRole('CONSEJERO'), obtenerMiClase);
router.post('/evaluar', requireAuth, requireRole('CONSEJERO'), evaluarRequisitos);
// Asistencia de su clase, solo para ver: la toman la dirección y el secretario.
router.get('/asistencia', requireAuth, requireRole('CONSEJERO'), resumenDeMiClase);
// Para el conquistador de su clase que se olvidó la contraseña.
router.post('/conquistadores/:id/restablecer-contrasena', requireAuth, requireRole('CONSEJERO'), restablecerPorConsejero);

module.exports = router;
