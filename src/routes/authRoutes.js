const express = require('express');
const {
  login,
  solicitarCuenta,
  obtenerPerfil,
  actualizarPerfil,
  cerrarSesion
} = require('../controllers/authController');
const requireAuth = require('../middlewares/authMiddleware');
const { subirFoto, borrarFoto } = require('../controllers/fotoPerfilController');

const router = express.Router();

router.post('/login', login);
router.post('/solicitar-cuenta', solicitarCuenta);

router.get('/me', requireAuth, obtenerPerfil);
router.patch('/me', requireAuth, actualizarPerfil);
router.delete('/sesiones', requireAuth, cerrarSesion);

// La foto llega como imagen cruda (no JSON). El límite de 1 MB deja que el controlador
// responda con su propio mensaje cuando supera el tope real.
const leerImagen = express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '1mb' });
router.put('/me/foto', requireAuth, leerImagen, subirFoto);
router.delete('/me/foto', requireAuth, borrarFoto);

module.exports = router;
