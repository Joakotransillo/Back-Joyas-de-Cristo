const express = require('express');
const { requireAuth, requireDireccionOSecretario } = require('../middlewares/authMiddleware');
const { obtenerAsistencia, guardarAsistencia } = require('../controllers/asistenciaController');

const router = express.Router();

// Toman asistencia la dirección y el secretario, con todos los chicos en una sola planilla.
// Los consejeros ven el resumen de su clase en /api/consejero/asistencia.
const quienesTomanAsistencia = [requireAuth, requireDireccionOSecretario];

router.get('/asistencia', ...quienesTomanAsistencia, obtenerAsistencia);
router.post('/asistencia', ...quienesTomanAsistencia, guardarAsistencia);

module.exports = router;
