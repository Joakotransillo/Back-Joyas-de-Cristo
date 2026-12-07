const express = require('express');
const { requireAuth, requireRole } = require('../middlewares/authMiddleware');
const {
  listarSolicitudes,
  obtenerCatalogo,
  responderSolicitud,
  obtenerMetricas,
  listarUsuarios,
  editarUsuario,
  darDeBajaUsuario,
  eliminarUsuario
} = require('../controllers/directorController');
const {
  listarPlanillas,
  obtenerPlanilla,
  agregarPagina,
  editarPlanilla,
  verPagina,
  borrarPagina,
  borrarPlanilla
} = require('../controllers/planillaMedicaController');
const { restablecerPorDireccion } = require('../controllers/contrasenaController');
const {
  obtenerEspecialidadDelPersonal,
  evaluarEspecialidadDelPersonal,
  quitarEspecialidadDelPersonal
} = require('../controllers/directorEspecialidadesController');
const {
  obtenerTesoreria,
  crearMovimiento,
  editarMovimiento,
  borrarMovimiento
} = require('../controllers/tesoreriaController');
const { crearEvento, editarEvento, borrarEvento } = require('../controllers/eventosController');

const router = express.Router();

// La bandeja de solicitudes la manejan la dirección y la secretaría.
const soloAdministracion = [requireAuth, requireRole('DIRECTOR', 'SECRETARIA')];

router.get('/solicitudes', ...soloAdministracion, listarSolicitudes);
router.get('/catalogo', ...soloAdministracion, obtenerCatalogo);
router.get('/metricas', ...soloAdministracion, obtenerMetricas);

// Ver usuarios: dirección y secretaría. Cambiar roles o dar de baja: solo dirección.
const soloDireccion = [requireAuth, requireRole('DIRECTOR')];
router.get('/usuarios', ...soloAdministracion, listarUsuarios);
router.patch('/usuarios/:id', ...soloDireccion, editarUsuario);
router.delete('/usuarios/:id', ...soloDireccion, darDeBajaUsuario);
// Solo para quien ya está dado de baja. No se puede deshacer.
router.delete('/usuarios/:id/permanente', ...soloDireccion, eliminarUsuario);
router.post('/usuarios/:id/restablecer-contrasena', ...soloDireccion, restablecerPorDireccion);
router.patch('/solicitudes/:id/responder', ...soloAdministracion, responderSolicitud);

// Planilla médica (datos de salud de menores): solo la dirección la ve y la carga.
// Cada página llega como archivo crudo; el límite de 6 MB deja que el controlador
// responda con su propio mensaje cuando supera el tope real (5 MB).
const leerArchivo = express.raw({ type: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'], limit: '6mb' });
router.get('/planillas-medicas', ...soloDireccion, listarPlanillas);
router.get('/planillas-medicas/:usuarioId', ...soloDireccion, obtenerPlanilla);
router.patch('/planillas-medicas/:usuarioId', ...soloDireccion, editarPlanilla);
router.delete('/planillas-medicas/:usuarioId', ...soloDireccion, borrarPlanilla);
router.post('/planillas-medicas/:usuarioId/paginas', ...soloDireccion, leerArchivo, agregarPagina);
router.get('/planillas-medicas/:usuarioId/paginas/:paginaId', ...soloDireccion, verPagina);
router.delete('/planillas-medicas/:usuarioId/paginas/:paginaId', ...soloDireccion, borrarPagina);

// Las especialidades de los consejeros y las propias las firma la dirección.
router.post('/especialidades/evaluar', ...soloDireccion, evaluarEspecialidadDelPersonal);
router.get('/especialidades/:id', ...soloDireccion, obtenerEspecialidadDelPersonal);
router.delete('/especialidades/:id/usuarios/:usuarioId', ...soloDireccion, quitarEspecialidadDelPersonal);

// Tesorería: la plata del club, con sus ingresos y gastos. Solo la dirección.
router.get('/tesoreria', ...soloDireccion, obtenerTesoreria);
router.post('/tesoreria/movimientos', ...soloDireccion, crearMovimiento);
router.patch('/tesoreria/movimientos/:id', ...soloDireccion, editarMovimiento);
router.delete('/tesoreria/movimientos/:id', ...soloDireccion, borrarMovimiento);

// Eventos del club: los carga la dirección; el calendario está en /api/eventos.
router.post('/eventos', ...soloDireccion, crearEvento);
router.patch('/eventos/:id', ...soloDireccion, editarEvento);
router.delete('/eventos/:id', ...soloDireccion, borrarEvento);

module.exports = router;
