const express = require('express');
const { requireAuth, requireRole, requireDireccionOSecretario } = require('../middlewares/authMiddleware');
const {
  listarSolicitudes,
  obtenerCatalogo,
  responderSolicitud,
  obtenerMetricas,
  listarUsuarios,
  crearUsuario,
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
  borrarMovimiento,
  requireVerTesoreria,
  requireCargarTesoreria
} = require('../controllers/tesoreriaController');
const {
  listarCuadernillos,
  obtenerCuadernilloParaEditar,
  crearSeccion,
  renombrarSeccion,
  borrarSeccion,
  moverSeccion,
  crearRequisito,
  editarRequisito,
  borrarRequisito,
  moverRequisito
} = require('../controllers/cuadernilloEditorController');

const router = express.Router();

// Lo que comparten la dirección y el secretario (un consejero con ese permiso):
// solicitudes, resumen, ver usuarios y planillas médicas.
const soloAdministracion = [requireAuth, requireDireccionOSecretario];

router.get('/solicitudes', ...soloAdministracion, listarSolicitudes);
router.get('/catalogo', ...soloAdministracion, obtenerCatalogo);
router.get('/metricas', ...soloAdministracion, obtenerMetricas);

// Ver usuarios: dirección y secretario. Cambiar roles, dar de baja o nombrar secretario: solo dirección.
const soloDireccion = [requireAuth, requireRole('DIRECTOR')];
router.get('/usuarios', ...soloAdministracion, listarUsuarios);
router.post('/usuarios', ...soloDireccion, crearUsuario);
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

// Tesorería: la plata del club. La carga el tesorero (un consejero con ese permiso);
// la dirección la ve siempre y la carga solo mientras no haya tesorero.
const verTesoreria = [requireAuth, requireVerTesoreria];
const cargarTesoreria = [requireAuth, requireCargarTesoreria];
router.get('/tesoreria', ...verTesoreria, obtenerTesoreria);
router.post('/tesoreria/movimientos', ...cargarTesoreria, crearMovimiento);
router.patch('/tesoreria/movimientos/:id', ...cargarTesoreria, editarMovimiento);
router.delete('/tesoreria/movimientos/:id', ...cargarTesoreria, borrarMovimiento);

// Cuadernillos de clase: los arma y los corrige solo la dirección (secciones y requisitos).
router.get('/cuadernillos', ...soloDireccion, listarCuadernillos);
router.get('/cuadernillos/:id', ...soloDireccion, obtenerCuadernilloParaEditar);
router.post('/cuadernillos/:id/secciones', ...soloDireccion, crearSeccion);
router.patch('/cuadernillos/secciones/:id', ...soloDireccion, renombrarSeccion);
router.delete('/cuadernillos/secciones/:id', ...soloDireccion, borrarSeccion);
router.post('/cuadernillos/secciones/:id/mover', ...soloDireccion, moverSeccion);
router.post('/cuadernillos/secciones/:id/requisitos', ...soloDireccion, crearRequisito);
router.patch('/cuadernillos/requisitos/:id', ...soloDireccion, editarRequisito);
router.delete('/cuadernillos/requisitos/:id', ...soloDireccion, borrarRequisito);
router.post('/cuadernillos/requisitos/:id/mover', ...soloDireccion, moverRequisito);

// Los eventos del club los carga el secretario: ver /api/eventos (eventosRoutes).

module.exports = router;
