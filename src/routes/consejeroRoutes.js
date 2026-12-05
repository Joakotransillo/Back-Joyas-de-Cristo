const express = require('express');
const { requireAuth, requireRole } = require('../middlewares/authMiddleware');
const { obtenerMiClase, evaluarRequisitos } = require('../controllers/consejeroController');
const { restablecerPorConsejero } = require('../controllers/contrasenaController');

const router = express.Router();

router.get('/mi-clase', requireAuth, requireRole('CONSEJERO'), obtenerMiClase);
router.post('/evaluar', requireAuth, requireRole('CONSEJERO'), evaluarRequisitos);
// Para el conquistador de su clase que se olvidó la contraseña.
router.post('/conquistadores/:id/restablecer-contrasena', requireAuth, requireRole('CONSEJERO'), restablecerPorConsejero);

module.exports = router;
