const express = require('express');
const { requireAuth, requireRole } = require('../middlewares/authMiddleware');
const { listarCategorias, listarEspecialidades, obtenerEspecialidad } = require('../controllers/especialidadesController');
const {
  obtenerParaEditar,
  crearEspecialidad,
  editarEspecialidad,
  borrarEspecialidad,
  crearPunto,
  editarPunto,
  borrarPunto,
  moverPunto,
  verParche,
  cambiarParche,
  quitarParche
} = require('../controllers/especialidadEditorController');

const router = express.Router();

// Cualquier integrante con sesión puede ver el catálogo y las preguntas.
// El controlador decide si incluye el desarrollo según el rol.
router.get('/categorias', requireAuth, listarCategorias);
router.get('/', requireAuth, listarEspecialidades);
router.get('/:id', requireAuth, obtenerEspecialidad);
router.get('/:id/parche', requireAuth, verParche);

// El parche llega crudo (el front lo achica antes de mandarlo).
const parserImagen = express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '1mb' });
const leerImagen = (req, res, next) => parserImagen(req, res, (error) => {
  if (!error) return next();
  if (error.status === 413 || error.type === 'entity.too.large') {
    return res.status(413).json({ mensaje: 'La imagen del parche pesa más de 1 MB' });
  }
  return res.status(400).json({ mensaje: 'No pudimos leer la imagen' });
});

// Crear, corregir y borrar especialidades, sus puntos y su parche: solo la dirección.
const soloDireccion = [requireAuth, requireRole('DIRECTOR')];
router.post('/', ...soloDireccion, crearEspecialidad);
router.patch('/puntos/:id', ...soloDireccion, editarPunto);
router.delete('/puntos/:id', ...soloDireccion, borrarPunto);
router.post('/puntos/:id/mover', ...soloDireccion, moverPunto);
router.get('/:id/editar', ...soloDireccion, obtenerParaEditar);
router.patch('/:id', ...soloDireccion, editarEspecialidad);
router.delete('/:id', ...soloDireccion, borrarEspecialidad);
router.post('/:id/puntos', ...soloDireccion, crearPunto);
router.put('/:id/parche', ...soloDireccion, leerImagen, cambiarParche);
router.delete('/:id/parche', ...soloDireccion, quitarParche);

module.exports = router;
