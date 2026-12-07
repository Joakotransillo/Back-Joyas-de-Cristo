const pool = require('../config/db');
const { FOTO_VERSION_SQL, fotoVersion } = require('./fotoPerfilController');

// El personal también hace especialidades. Las de los consejeros y las propias las firma la dirección
// (las de los conquistadores, su consejero). Mismo esquema que consejeroEspecialidadesController.

// Personas que firma la dirección: los consejeros activos y el propio director.
const ALCANCE_SQL = "u.estado = 'ACTIVO' AND (u.rol = 'CONSEJERO' OR u.id = ?)";
const MAX_PERSONAS = 200;

const crearError = (status, mensaje) => Object.assign(new Error(mensaje), { status });
const parsearId = (valor) => (typeof valor === 'string' && /^\d+$/.test(valor) ? Number(valor) : valor);
const esIdValido = (valor) => Number.isSafeInteger(valor) && valor > 0;

const especialidadExistente = async (conexion, especialidadId) => {
  const [filas] = await conexion.execute('SELECT id, nombre, codigo FROM especialidades WHERE id = ?', [especialidadId]);
  if (filas.length === 0) throw crearError(404, 'No encontramos esa especialidad');
  return filas[0];
};

const responderError = (res, error, ruta) => {
  if (error.status) return res.status(error.status).json({ mensaje: error.message });
  console.error(`Error en ${ruta}:`, error);
  return res.status(500).json({ mensaje: 'Error interno del servidor' });
};

/**
 * GET /api/director/especialidades/:id
 * Los consejeros activos y el propio director, y si ya tienen aprobada esa especialidad.
 */
const obtenerEspecialidadDelPersonal = async (req, res) => {
  const especialidadId = parsearId(req.params.id);
  if (!esIdValido(especialidadId)) {
    return res.status(400).json({ mensaje: 'El identificador de la especialidad no es válido' });
  }

  try {
    const especialidad = await especialidadExistente(pool, especialidadId);
    const [filas] = await pool.execute(
      `SELECT u.id, u.nombre_completo, u.rol,
         cl.id AS clase_id, cl.nombre AS clase_nombre, cl.color_insignia,
         ${FOTO_VERSION_SQL},
         eu.fecha_completado,
         evaluador.nombre_completo AS evaluador_nombre
       FROM usuarios AS u
       LEFT JOIN clases AS cl ON cl.id = u.clase_actual_id
       LEFT JOIN fotos_perfil AS foto ON foto.usuario_id = u.id
       LEFT JOIN especialidades_usuario AS eu ON eu.usuario_id = u.id AND eu.especialidad_id = ?
       LEFT JOIN usuarios AS evaluador ON evaluador.id = eu.evaluador_id
       WHERE ${ALCANCE_SQL}
       ORDER BY u.id = ? DESC, u.nombre_completo, u.id`,
      [especialidadId, req.auth.userId, req.auth.userId]
    );

    return res.json({
      especialidad,
      personas: filas.map((fila) => ({
        id: fila.id,
        nombre_completo: fila.nombre_completo,
        rol: fila.rol,
        es_vos: fila.id === req.auth.userId,
        foto_version: fotoVersion(fila),
        clase: fila.clase_id === null ? null : { id: fila.clase_id, nombre: fila.clase_nombre, color_insignia: fila.color_insignia },
        aprobada: fila.fecha_completado !== null,
        fecha_completado: fila.fecha_completado,
        evaluador_nombre: fila.evaluador_nombre
      }))
    });
  } catch (error) {
    return responderError(res, error, 'GET /api/director/especialidades/:id');
  }
};

/**
 * POST /api/director/especialidades/evaluar
 * Cuerpo: { especialidad_id, usuarios_ids: [..] }
 * Aprueba la especialidad a consejeros activos o al propio director. Si alguno no corresponde, no se guarda nada.
 */
const evaluarEspecialidadDelPersonal = async (req, res) => {
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : null;
  if (!body || Object.keys(body).some((campo) => !['especialidad_id', 'usuarios_ids'].includes(campo))) {
    return res.status(400).json({ mensaje: 'Enviá solo especialidad_id y usuarios_ids' });
  }
  const especialidadId = body.especialidad_id;
  const usuariosIds = body.usuarios_ids;
  if (!esIdValido(especialidadId)) return res.status(400).json({ mensaje: 'especialidad_id debe ser un entero positivo' });
  if (!Array.isArray(usuariosIds) || usuariosIds.length === 0) {
    return res.status(400).json({ mensaje: 'Indicá al menos una persona en usuarios_ids' });
  }
  if (usuariosIds.length > MAX_PERSONAS) {
    return res.status(400).json({ mensaje: `No se pueden aprobar más de ${MAX_PERSONAS} personas a la vez` });
  }
  if (!usuariosIds.every(esIdValido)) return res.status(400).json({ mensaje: 'Cada id de usuarios_ids debe ser un entero positivo' });
  if (new Set(usuariosIds).size !== usuariosIds.length) return res.status(400).json({ mensaje: 'No repitas personas' });

  let conexion;
  let enTransaccion = false;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();
    enTransaccion = true;
    await especialidadExistente(conexion, especialidadId);

    const marcas = usuariosIds.map(() => '?').join(', ');
    const [validos] = await conexion.execute(
      `SELECT u.id FROM usuarios AS u WHERE u.id IN (${marcas}) AND ${ALCANCE_SQL} FOR UPDATE`,
      [...usuariosIds, req.auth.userId]
    );
    if (validos.length !== usuariosIds.length) {
      throw crearError(404, 'Solo podés aprobar a consejeros activos y a vos mismo');
    }

    // Los que ya la tenían conservan su fecha y quién se la aprobó.
    const [existentes] = await conexion.execute(
      `SELECT usuario_id FROM especialidades_usuario WHERE especialidad_id = ? AND usuario_id IN (${marcas}) FOR UPDATE`,
      [especialidadId, ...usuariosIds]
    );
    const yaAprobados = new Set(existentes.map((fila) => fila.usuario_id));
    const nuevos = usuariosIds.filter((id) => !yaAprobados.has(id));
    if (nuevos.length > 0) {
      await conexion.execute(
        `INSERT INTO especialidades_usuario (usuario_id, especialidad_id, evaluador_id)
         VALUES ${nuevos.map(() => '(?, ?, ?)').join(', ')}`,
        nuevos.flatMap((id) => [id, especialidadId, req.auth.userId])
      );
    }

    await conexion.commit();
    enTransaccion = false;
    return res.json({ mensaje: 'Especialidad aprobada', aprobadas: nuevos.length, ya_aprobadas: yaAprobados.size });
  } catch (error) {
    if (conexion && enTransaccion) await conexion.rollback().catch(() => {});
    return responderError(res, error, 'POST /api/director/especialidades/evaluar');
  } finally {
    if (conexion) conexion.release();
  }
};

/**
 * DELETE /api/director/especialidades/:id/usuarios/:usuarioId
 * Deshace una aprobación de un consejero o del propio director.
 */
const quitarEspecialidadDelPersonal = async (req, res) => {
  const especialidadId = parsearId(req.params.id);
  const usuarioId = parsearId(req.params.usuarioId);
  if (!esIdValido(especialidadId) || !esIdValido(usuarioId)) {
    return res.status(400).json({ mensaje: 'Los identificadores no son válidos' });
  }

  try {
    const [resultado] = await pool.execute(
      `DELETE eu FROM especialidades_usuario AS eu
       JOIN usuarios AS u ON u.id = eu.usuario_id
       WHERE eu.especialidad_id = ? AND eu.usuario_id = ? AND ${ALCANCE_SQL}`,
      [especialidadId, usuarioId, req.auth.userId]
    );
    if (resultado.affectedRows === 0) {
      return res.status(404).json({ mensaje: 'Esa persona no tiene aprobada esta especialidad o no la firmás vos' });
    }
    return res.json({ mensaje: 'Aprobación quitada' });
  } catch (error) {
    return responderError(res, error, 'DELETE /api/director/especialidades/:id/usuarios/:usuarioId');
  }
};

module.exports = { obtenerEspecialidadDelPersonal, evaluarEspecialidadDelPersonal, quitarEspecialidadDelPersonal };
