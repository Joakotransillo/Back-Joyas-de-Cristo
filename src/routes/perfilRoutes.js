const express = require('express');
const { requireAuth, requireRole } = require('../middlewares/authMiddleware');
const { obtenerPerfilDe, marcarClaseCompletada, quitarClaseCompletada } = require('../controllers/perfilController');

const router = express.Router();

// Quién puede ver cada perfil lo decide el controlador.
router.get('/:id', requireAuth, obtenerPerfilDe);
// Las clases completadas (la investidura) las marca la dirección.
router.put('/:id/clases/:claseId', requireAuth, requireRole('DIRECTOR'), marcarClaseCompletada);
router.delete('/:id/clases/:claseId', requireAuth, requireRole('DIRECTOR'), quitarClaseCompletada);

module.exports = router;
