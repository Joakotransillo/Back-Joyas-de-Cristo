const express = require('express');
const { requireAuth, requireRole, requireDireccionOSecretario } = require('../middlewares/authMiddleware');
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

// Lo que comparten la dirección y el secretario (un consejero con ese permiso):
// solicitudes, resumen, ver usuarios, planillas médicas y tesorería.
const soloAdministracion = [requireAuth, requireDireccionOSecretario];

router.get('/solicitudes', ...soloAdministracion, listarSolicitudes);
router.get('/catalogo', ...soloAdministracion, obtenerCatalogo);
router.get('/metricas', ...soloAdministracion, obtenerMetricas);

// Ver usuarios: dirección y secretario. Cambiar roles, dar de baja o nombrar secretario: solo dirección.
const soloDireccion = [requireAuth, requireRole('DIRECTOR')];
router.get('/usuarios', ...soloAdministracion, listarUsuarios);
router.patch('/usuarios/:id', ...soloDireccion, editarUsuario);
router.delete('/usuarios/:id', ...soloDireccion, darDeBajaUsuario);
// Solo para quien ya está dado de baja. No se puede deshacer.
router.delete('/usuarios/:id/permanente', ...soloDireccion, eliminarUsuario);
router.post('/usuarios/:id/restablecer-contrasena', ...soloDireccion, restablecerPorDireccion);
router.patch('/solicitudes/:id/responder', ...soloAdministracion, responderSolicitud);

// Planilla médica (datos de salud de menores): la ven y la cargan la dirección y el secretario.
// Cada página llega como archivo crudo; el límite de 6 MB deja que el controlador
// responda con su propio mensaje cuando supera el tope real (5 MB).
const leerArchivo = express.raw({ type: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'], limit: '6mb' });
router.get('/planillas-medicas', ...soloAdministracion, listarPlanillas);
router.get('/planillas-medicas/:usuarioId', ...soloAdministracion, obtenerPlanilla);
router.patch('/planillas-medicas/:usuarioId', ...soloAdministracion, editarPlanilla);
router.delete('/planillas-medicas/:usuarioId', ...soloAdministracion, borrarPlanilla);
router.post('/planillas-medicas/:usuarioId/paginas', ...soloAdministracion, leerArchivo, agregarPagina);
router.get('/planillas-medicas/:usuarioId/paginas/:paginaId', ...soloAdministracion, verPagina);
router.delete('/planillas-medicas/:usuarioId/paginas/:paginaId', ...soloAdministracion, borrarPagina);

// Las especialidades de los consejeros y las propias las firma la dirección.
router.post('/especialidades/evaluar', ...soloDireccion, evaluarEspecialidadDelPersonal);
router.get('/especialidades/:id', ...soloDireccion, obtenerEspecialidadDelPersonal);
router.delete('/especialidades/:id/usuarios/:usuarioId', ...soloDireccion, quitarEspecialidadDelPersonal);

// Tesorería: la plata del club, con sus ingresos y gastos. Dirección y secretario.
router.get('/tesoreria', ...soloAdministracion, obtenerTesoreria);
router.post('/tesoreria/movimientos', ...soloAdministracion, crearMovimiento);
router.patch('/tesoreria/movimientos/:id', ...soloAdministracion, editarMovimiento);
router.delete('/tesoreria/movimientos/:id', ...soloAdministracion, borrarMovimiento);

// Eventos del club: los carga la dirección; el calendario está en /api/eventos.
router.post('/eventos', ...soloDireccion, crearEvento);
router.patch('/eventos/:id', ...soloDireccion, editarEvento);
router.delete('/eventos/:id', ...soloDireccion, borrarEvento);

module.exports = router;
