const pool = require('../config/db');
const { FOTO_VERSION_SQL, fotoVersion } = require('./fotoPerfilController');
const { claseDelConsejero } = require('./claseDelConsejero');

// Lo que se marca de cada chico. Solo cuenta si estuvo presente (ver puntosController).
const CAMPOS = ['presente', 'biblia', 'cuota', 'panuelo', 'tarea'];
const MAX_REGISTROS = 300;

const crearError = (status, mensaje) => Object.assign(new Error(mensaje), { status });

// Fecha válida en formato AAAA-MM-DD que no sea futura.
function fechaValida(valor) {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const fecha = new Date(valor + 'T00:00:00Z');
  if (Number.isNaN(fecha.getTime()) || fecha.toISOString().slice(0, 10) !== valor) return false;
  const manana = new Date();
  manana.setUTCDate(manana.getUTCDate() + 1);
  return fecha <= manana;
}

/**
 * Decide qué grupo puede ver o cargar el usuario:
 * el consejero, los chicos de la clase que guía (de cualquier unidad);
 * secretaría y dirección, la unidad que pidan (o la primera).
 * Devuelve { unidad, clase, columna }: columna es por dónde se filtra a los chicos.
 */
async function resolverGrupo(conexion, auth, unidadPedida) {
  if (auth.rol === 'CONSEJERO') {
    if (unidadPedida) throw crearError(403, 'Solo podés tomar asistencia de tu clase');
    const clase = await claseDelConsejero(conexion, auth.userId);
    return { unidad: null, clase, columna: 'clase_actual_id', id: clase.id };
  }

  const [filas] = unidadPedida
    ? await conexion.execute('SELECT id, nombre FROM unidades WHERE id = ?', [unidadPedida])
    : await conexion.execute('SELECT id, nombre FROM unidades ORDER BY nombre LIMIT 1');
  if (filas.length === 0) {
    throw crearError(unidadPedida ? 404 : 409, unidadPedida ? 'La unidad no existe' : 'Todavía no hay unidades cargadas');
  }
  return { unidad: filas[0], clase: null, columna: 'unidad_id', id: filas[0].id };
}

/**
 * GET /api/secretaria/asistencia?fecha=AAAA-MM-DD&unidad_id=N
 * Planilla de una unidad (o de la clase del consejero) para una fecha, con lo que ya se haya cargado.
 */
const obtenerAsistencia = async (req, res) => {
  const fecha = req.query.fecha;
  if (!fechaValida(fecha)) {
    return res.status(400).json({ mensaje: 'Indicá una fecha válida (AAAA-MM-DD) que no sea futura' });
  }
  const unidadPedida = req.query.unidad_id ? Number(req.query.unidad_id) : null;
  if (unidadPedida !== null && (!Number.isSafeInteger(unidadPedida) || unidadPedida < 1)) {
    return res.status(400).json({ mensaje: 'La unidad no es válida' });
  }

  try {
    const grupo = await resolverGrupo(pool, req.auth, unidadPedida);

    const [filas] = await pool.execute(
      `SELECT
        c.id, c.nombre_completo,
        cl.nombre AS clase_nombre, cl.color_insignia,
        un.id AS unidad_id, un.nombre AS unidad_nombre,
        a.presente, a.biblia, a.cuota, a.panuelo, a.tarea,
        ${FOTO_VERSION_SQL}
      FROM usuarios AS c
      LEFT JOIN fotos_perfil AS foto ON foto.usuario_id = c.id
      LEFT JOIN clases AS cl ON cl.id = c.clase_actual_id
      LEFT JOIN unidades AS un ON un.id = c.unidad_id
      LEFT JOIN asistencia AS a ON a.usuario_id = c.id AND a.fecha = ?
      WHERE c.${grupo.columna} = ? AND c.rol = 'CONQUISTADOR' AND c.estado = 'ACTIVO'
      ORDER BY c.nombre_completo, c.id`,
      [fecha, grupo.id]
    );

    let unidades = [];
    if (req.auth.rol !== 'CONSEJERO') {
      [unidades] = await pool.execute('SELECT id, nombre FROM unidades ORDER BY nombre');
    }

    const conquistadores = filas.map((fila) => ({
      id: fila.id,
      nombre_completo: fila.nombre_completo,
      foto_version: fotoVersion(fila),
      clase: fila.clase_nombre ? { nombre: fila.clase_nombre, color_insignia: fila.color_insignia } : null,
      unidad: fila.unidad_id === null ? null : { id: fila.unidad_id, nombre: fila.unidad_nombre },
      registro: fila.presente === null
        ? null
        : Object.fromEntries(CAMPOS.map((campo) => [campo, Boolean(fila[campo])]))
    }));

    return res.json({
      fecha,
      unidad: grupo.unidad,
      clase: grupo.clase,
      unidades,
      guardada: conquistadores.some((item) => item.registro !== null),
      conquistadores
    });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ mensaje: error.message });
    console.error('Error en GET /api/secretaria/asistencia:', error);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

/**
 * POST /api/secretaria/asistencia
 * Body: { fecha, unidad_id?, registros: [{ conquistador_id, presente, biblia, cuota, panuelo, tarea }] }
 * Guarda (o corrige) la asistencia de una unidad (o de la clase del consejero).
 * Si no estuvo presente, el resto queda en falso.
 */
const guardarAsistencia = async (req, res) => {
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  if (!fechaValida(body.fecha)) {
    return res.status(400).json({ mensaje: 'Indicá una fecha válida (AAAA-MM-DD) que no sea futura' });
  }
  if (!Array.isArray(body.registros) || body.registros.length === 0) {
    return res.status(400).json({ mensaje: 'Indicá al menos un registro de asistencia' });
  }
  if (body.registros.length > MAX_REGISTROS) {
    return res.status(400).json({ mensaje: `No se pueden guardar más de ${MAX_REGISTROS} registros a la vez` });
  }

  const vistos = new Set();
  for (const registro of body.registros) {
    if (!registro || typeof registro !== 'object' || !Number.isSafeInteger(registro.conquistador_id) || registro.conquistador_id < 1) {
      return res.status(400).json({ mensaje: 'Cada registro necesita un conquistador_id válido' });
    }
    if (vistos.has(registro.conquistador_id)) {
      return res.status(400).json({ mensaje: 'No repitas conquistadores en la misma planilla' });
    }
    vistos.add(registro.conquistador_id);
    if (CAMPOS.some((campo) => registro[campo] !== undefined && typeof registro[campo] !== 'boolean')) {
      return res.status(400).json({ mensaje: 'Presente, Biblia, cuota, pañuelo y tarea deben ser verdadero o falso' });
    }
  }

  const unidadPedida = body.unidad_id === undefined || body.unidad_id === null ? null : Number(body.unidad_id);
  if (unidadPedida !== null && (!Number.isSafeInteger(unidadPedida) || unidadPedida < 1)) {
    return res.status(400).json({ mensaje: 'La unidad no es válida' });
  }

  let conexion;
  let transaccion = false;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();
    transaccion = true;

    const grupo = await resolverGrupo(conexion, req.auth, unidadPedida);
    const ids = [...vistos];
    const [miembros] = await conexion.execute(
      `SELECT id FROM usuarios
       WHERE id IN (${ids.map(() => '?').join(', ')})
         AND ${grupo.columna} = ? AND rol = 'CONQUISTADOR' AND estado = 'ACTIVO'`,
      [...ids, grupo.id]
    );
    if (miembros.length !== ids.length) {
      throw crearError(400, grupo.clase
        ? 'Uno o más conquistadores no son de tu clase o no están activos'
        : 'Uno o más conquistadores no pertenecen a la unidad o no están activos');
    }

    const valores = body.registros.map((registro) => {
      const presente = registro.presente === true;
      return [
        registro.conquistador_id,
        body.fecha,
        presente,
        presente && registro.biblia === true,
        presente && registro.cuota === true,
        presente && registro.panuelo === true,
        presente && registro.tarea === true,
        req.auth.userId
      ];
    });

    await conexion.query(
      `INSERT INTO asistencia (usuario_id, fecha, presente, biblia, cuota, panuelo, tarea, registrado_por)
       VALUES ?
       ON DUPLICATE KEY UPDATE
         presente = VALUES(presente),
         biblia = VALUES(biblia),
         cuota = VALUES(cuota),
         panuelo = VALUES(panuelo),
         tarea = VALUES(tarea),
         registrado_por = VALUES(registrado_por)`,
      [valores]
    );

    await conexion.commit();
    transaccion = false;

    return res.json({
      mensaje: 'Asistencia guardada',
      fecha: body.fecha,
      unidad: grupo.unidad,
      clase: grupo.clase,
      guardados: valores.length,
      presentes: valores.filter((valor) => valor[2]).length
    });
  } catch (error) {
    if (conexion && transaccion) await conexion.rollback().catch(() => {});
    if (error.status) return res.status(error.status).json({ mensaje: error.message });
    console.error('Error en POST /api/secretaria/asistencia:', error);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  } finally {
    if (conexion) conexion.release();
  }
};

module.exports = { obtenerAsistencia, guardarAsistencia };
