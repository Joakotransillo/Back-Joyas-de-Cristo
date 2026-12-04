const express = require('express');
const { requireAuth, requireRole } = require('../middlewares/authMiddleware');
const {
  obtenerCuadernilloDeConquistador,
  obtenerFichaDeConquistador,
  quitarFirma
} = require('../controllers/consejeroCuadernilloController');

const router = express.Router();

// Se monta en /api/consejero junto a consejeroRoutes.
router.get('/conquistadores/:id/cuadernillo', requireAuth, requireRole('CONSEJERO'), obtenerCuadernilloDeConquistador);
router.get('/conquistadores/:id/ficha', requireAuth, requireRole('CONSEJERO'), obtenerFichaDeConquistador);
router.delete('/conquistadores/:id/requisitos/:requisitoId', requireAuth, requireRole('CONSEJERO'), quitarFirma);

module.exports = router;
