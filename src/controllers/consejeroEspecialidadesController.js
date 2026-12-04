const pool = require('../config/db');

// Una unidad tiene pocos conquistadores; el tope solo evita pedidos desmedidos.
const MAX_CONQUISTADORES = 200;

const crearError = (status, mensaje) => Object.assign(new Error(mensaje), { status });

const parsearId = (valor) => (typeof valor === 'string' && /^\d+$/.test(valor) ? Number(valor) : valor);
const esIdValido = (valor) => Number.isSafeInteger(valor) && valor > 0;

// Unidad del consejero autenticado. Sin unidad no puede aprobar a nadie.
const unidadDelConsejero = async (conexion, consejeroId) => {
  const [filas] = await conexion.execute(
    `SELECT consejero.unidad_id, unidad.nombre AS unidad_nombre
     FROM usuarios AS consejero
     LEFT JOIN unidades AS unidad ON unidad.id = consejero.unidad_id
     WHERE consejero.id = ? AND consejero.rol = 'CONSEJERO' AND consejero.estado = 'ACTIVO'`,
    [consejeroId]
  );

  if (filas.length === 0) throw crearError(404, 'No se encontró el consejero autenticado');
  if (filas[0].unidad_id === null || !filas[0].unidad_nombre) {
    throw crearError(409, 'No tenés una unidad asignada');
  }
  return { id: filas[0].unidad_id, nombre: filas[0].unidad_nombre };
};

const especialidadExistente = async (conexion, especialidadId) => {
  const [filas] = await conexion.execute(
    'SELECT id, nombre, codigo FROM especialidades WHERE id = ?',
    [especialidadId]
  );
  if (filas.length === 0) throw crearError(404, 'No encontramos esa especialidad');
  return filas[0];
};

const responderError = (res, error, ruta) => {
  if (error.status) return res.status(error.status).json({ mensaje: error.message });
  console.error(`Error en ${ruta}:`, error);
  return res.status(500).json({ mensaje: 'Error interno del servidor' });
};

/**
 * GET /api/consejero/especialidades/:id
 * Los conquistadores de la unidad del consejero y si ya aprobaron esa especialidad.
 */
const obtenerEspecialidadEnUnidad = async (req, res) => {
  const especialidadId = parsearId(req.params.id);
  if (!esIdValido(especialidadId)) {
    return res.status(400).json({ mensaje: 'El identificador de la especialidad no es válido' });
  }

  try {
    const unidad = await unidadDelConsejero(pool, req.auth.userId);
    const especialidad = await especialidadExistente(pool, especialidadId);

    const [filas] = await pool.execute(
      `SELECT c.id, c.nombre_completo,
         cl.nombre AS clase_nombre, cl.color_insignia,
         eu.fecha_completado,
         evaluador.nombre_completo AS evaluador_nombre
       FROM usuarios AS c
       LEFT JOIN clases AS cl ON cl.id = c.clase_actual_id
       LEFT JOIN especialidades_usuario AS eu
         ON eu.usuario_id = c.id AND eu.especialidad_id = ?
       LEFT JOIN usuarios AS evaluador ON evaluador.id = eu.evaluador_id
       WHERE c.unidad_id = ? AND c.rol = 'CONQUISTADOR' AND c.estado = 'ACTIVO'
       ORDER BY c.nombre_completo, c.id`,
      [especialidadId, unidad.id]
    );

    return res.json({
      especialidad,
      unidad,
      conquistadores: filas.map((fila) => ({
        id: fila.id,
        nombre_completo: fila.nombre_completo,
        clase: fila.clase_nombre ? { nombre: fila.clase_nombre, color_insignia: fila.color_insignia } : null,
        aprobada: fila.fecha_completado !== null,
        fecha_completado: fila.fecha_completado,
        evaluador_nombre: fila.evaluador_nombre
      }))
    });
  } catch (error) {
    return responderError(res, error, 'GET /api/consejero/especialidades/:id');
  }
};

/**
 * POST /api/consejero/especialidades/evaluar
 * Cuerpo: { especialidad_id, conquistadores_ids: [..] }
 * Aprueba la especialidad a uno o varios conquistadores de la unidad del consejero.
 * Si alguno no es de su unidad, no se guarda nada.
 */
const evaluarEspecialidad = async (req, res) => {
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : null;
  if (!body || Object.keys(body).some((campo) => !['especialidad_id', 'conquistadores_ids'].includes(campo))) {
    return res.status(400).json({ mensaje: 'Enviá solo especialidad_id y conquistadores_ids' });
  }

  const especialidadId = body.especialidad_id;
  const conquistadoresIds = body.conquistadores_ids;

  if (!esIdValido(especialidadId)) {
    return res.status(400).json({ mensaje: 'especialidad_id debe ser un entero positivo' });
  }
  if (!Array.isArray(conquistadoresIds) || conquistadoresIds.length === 0) {
    return res.status(400).json({ mensaje: 'Indicá al menos un conquistador en conquistadores_ids' });
  }
  if (conquistadoresIds.length > MAX_CONQUISTADORES) {
    return res.status(400).json({ mensaje: `No se pueden aprobar más de ${MAX_CONQUISTADORES} conquistadores a la vez` });
  }
  if (!conquistadoresIds.every(esIdValido)) {
    return res.status(400).json({ mensaje: 'Cada conquistador_id debe ser un entero positivo' });
  }
  if (new Set(conquistadoresIds).size !== conquistadoresIds.length) {
    return res.status(400).json({ mensaje: 'No repitas conquistadores' });
  }

  let conexion;
  let enTransaccion = false;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();
    enTransaccion = true;

    const unidad = await unidadDelConsejero(conexion, req.auth.userId);
    await especialidadExistente(conexion, especialidadId);

    const marcas = conquistadoresIds.map(() => '?').join(', ');
    const [propios] = await conexion.execute(
      `SELECT id FROM usuarios
       WHERE id IN (${marcas}) AND unidad_id = ? AND rol = 'CONQUISTADOR' AND estado = 'ACTIVO'
       FOR UPDATE`,
      [...conquistadoresIds, unidad.id]
    );
    if (propios.length !== conquistadoresIds.length) {
      throw crearError(404, 'Uno o más conquistadores no pertenecen a tu unidad o no están activos');
    }

    // Los que ya la tenían conservan su fecha y su evaluador originales. Se consultan
    // antes porque affectedRows de MySQL cuenta también las filas que ya existían.
    const [existentes] = await conexion.execute(
      `SELECT usuario_id FROM especialidades_usuario
       WHERE especialidad_id = ? AND usuario_id IN (${marcas})
       FOR UPDATE`,
      [especialidadId, ...conquistadoresIds]
    );
    const yaAprobados = new Set(existentes.map((fila) => fila.usuario_id));
    const nuevos = conquistadoresIds.filter((id) => !yaAprobados.has(id));

    if (nuevos.length > 0) {
      await conexion.execute(
        `INSERT INTO especialidades_usuario (usuario_id, especialidad_id, evaluador_id)
         VALUES ${nuevos.map(() => '(?, ?, ?)').join(', ')}`,
        nuevos.flatMap((id) => [id, especialidadId, req.auth.userId])
      );
    }

    await conexion.commit();
    enTransaccion = false;

    return res.json({
      mensaje: 'Especialidad aprobada',
      aprobadas: nuevos.length,
      ya_aprobadas: yaAprobados.size
    });
  } catch (error) {
    if (conexion && enTransaccion) await conexion.rollback().catch(() => {});
    return responderError(res, error, 'POST /api/consejero/especialidades/evaluar');
  } finally {
    if (conexion) conexion.release();
  }
};

/**
 * DELETE /api/consejero/especialidades/:id/conquistadores/:conquistadorId
 * Deshace una aprobación (por ejemplo, si se tildó al chico equivocado).
 * Solo para conquistadores de la unidad del consejero.
 */
const quitarEspecialidad = async (req, res) => {
  const especialidadId = parsearId(req.params.id);
  const conquistadorId = parsearId(req.params.conquistadorId);
  if (!esIdValido(especialidadId) || !esIdValido(conquistadorId)) {
    return res.status(400).json({ mensaje: 'Los identificadores no son válidos' });
  }

  try {
    const unidad = await unidadDelConsejero(pool, req.auth.userId);
    const [resultado] = await pool.execute(
      `DELETE eu FROM especialidades_usuario AS eu
       JOIN usuarios AS c ON c.id = eu.usuario_id
       WHERE eu.especialidad_id = ? AND eu.usuario_id = ?
         AND c.unidad_id = ? AND c.rol = 'CONQUISTADOR'`,
      [especialidadId, conquistadorId, unidad.id]
    );

    if (resultado.affectedRows === 0) {
      return res.status(404).json({ mensaje: 'Ese conquistador de tu unidad no tiene aprobada esta especialidad' });
    }
    return res.json({ mensaje: 'Aprobación quitada' });
  } catch (error) {
    return responderError(res, error, 'DELETE /api/consejero/especialidades/:id/conquistadores/:conquistadorId');
  }
};

module.exports = { obtenerEspecialidadEnUnidad, evaluarEspecialidad, quitarEspecialidad };
