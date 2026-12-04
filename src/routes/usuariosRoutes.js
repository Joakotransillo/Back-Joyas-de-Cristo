const express = require('express');
const { requireAuth } = require('../middlewares/authMiddleware');
const { verFoto } = require('../controllers/fotoPerfilController');

const router = express.Router();

// Quién puede ver cada foto lo decide el controlador.
router.get('/:id/foto', requireAuth, verFoto);

module.exports = router;
