const pool = require('../config/db');
const { FOTO_VERSION_SQL, fotoVersion } = require('./fotoPerfilController');
const { claseDelConsejero } = require('./claseDelConsejero');

// Lo que se marca de cada chico. Solo cuenta si estuvo presente (ver puntosController).
const CAMPOS = ['presente', 'biblia', 'cuota', 'panuelo'];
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
 * La cuota es por mes: qué día la pagó cada chico en el mes de esa fecha, sin contar ese mismo día.
 * Devuelve un Map de usuario_id a 'AAAA-MM-DD' (el primero, si quedó repetida de antes).
 */
async function cuotasDelMes(db, fecha, ids = null) {
  if (ids && ids.length === 0) return new Map();
  const [filas] = await db.query(
    `SELECT usuario_id, DATE_FORMAT(MIN(fecha), '%Y-%m-%d') AS fecha
     FROM asistencia
     WHERE cuota = TRUE AND fecha BETWEEN ? AND LAST_DAY(?) AND fecha <> ?
       ${ids ? 'AND usuario_id IN (?)' : ''}
     GROUP BY usuario_id`,
    [fecha.slice(0, 8) + '01', fecha, fecha, ...(ids ? [ids] : [])]
  );
  return new Map(filas.map((fila) => [fila.usuario_id, fila.fecha]));
}

/**
 * GET /api/secretaria/asistencia?fecha=AAAA-MM-DD
 * Planilla de un sábado con todos los conquistadores activos (por unidad y nombre) y lo que ya se cargó.
 * cuota_pagada es el otro día del mes en que ya pagó la cuota (o null): en ese caso no se vuelve a marcar.
 * La toman la dirección y el secretario; los consejeros ven el resumen de su clase (resumenDeMiClase).
 */
const obtenerAsistencia = async (req, res) => {
  const fecha = req.query.fecha;
  if (!fechaValida(fecha)) {
    return res.status(400).json({ mensaje: 'Indicá una fecha válida (AAAA-MM-DD) que no sea futura' });
  }

  try {
    const [filas] = await pool.execute(
      `SELECT
        c.id, c.nombre_completo,
        cl.nombre AS clase_nombre, cl.color_insignia,
        un.id AS unidad_id, un.nombre AS unidad_nombre,
        a.presente, a.biblia, a.cuota, a.panuelo,
        ${FOTO_VERSION_SQL}
      FROM usuarios AS c
      LEFT JOIN fotos_perfil AS foto ON foto.usuario_id = c.id
      LEFT JOIN clases AS cl ON cl.id = c.clase_actual_id
      LEFT JOIN unidades AS un ON un.id = c.unidad_id
      LEFT JOIN asistencia AS a ON a.usuario_id = c.id AND a.fecha = ?
      WHERE c.rol = 'CONQUISTADOR' AND c.estado = 'ACTIVO'
      ORDER BY un.nombre IS NULL, un.nombre, c.nombre_completo, c.id`,
      [fecha]
    );

    const pagadas = await cuotasDelMes(pool, fecha);
    const conquistadores = filas.map((fila) => ({
      id: fila.id,
      nombre_completo: fila.nombre_completo,
      foto_version: fotoVersion(fila),
      clase: fila.clase_nombre ? { nombre: fila.clase_nombre, color_insignia: fila.color_insignia } : null,
      unidad: fila.unidad_id === null ? null : { id: fila.unidad_id, nombre: fila.unidad_nombre },
      registro: fila.presente === null
        ? null
        : {
          ...Object.fromEntries(CAMPOS.map((campo) => [campo, Boolean(fila[campo])])),
          cuota: Boolean(fila.cuota) && !pagadas.has(fila.id)
        },
      cuota_pagada: pagadas.get(fila.id) || null
    }));

    return res.json({
      fecha,
      guardada: conquistadores.some((item) => item.registro !== null),
      conquistadores
    });
  } catch (error) {
    console.error('Error en GET /api/secretaria/asistencia:', error);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

/**
 * POST /api/secretaria/asistencia
 * Body: { fecha, registros: [{ conquistador_id, presente, biblia, cuota, panuelo }] }
 * Guarda (o corrige) la asistencia de un sábado. Si no estuvo presente, el resto queda en falso.
 * La cuota va una sola vez por mes: si ya la pagó otro día, no se marca de nuevo, el resto se guarda igual
 * y se avisa en cuotas_repetidas.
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
      return res.status(400).json({ mensaje: 'Presente, Biblia, cuota y pañuelo deben ser verdadero o falso' });
    }
  }

  let conexion;
  let transaccion = false;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();
    transaccion = true;

    const ids = [...vistos];
    // Se bloquean los chicos para que dos planillas del mismo mes guardadas a la vez no marquen dos cuotas.
    const [miembros] = await conexion.execute(
      `SELECT id, nombre_completo FROM usuarios
       WHERE id IN (${ids.map(() => '?').join(', ')})
         AND rol = 'CONQUISTADOR' AND estado = 'ACTIVO'
       ORDER BY id
       FOR UPDATE`,
      ids
    );
    if (miembros.length !== ids.length) {
      throw crearError(400, 'Uno o más conquistadores no existen o no están activos');
    }

    const pagadas = await cuotasDelMes(conexion, body.fecha, ids);
    const nombres = new Map(miembros.map((miembro) => [miembro.id, miembro.nombre_completo]));
    const cuotasRepetidas = body.registros
      .filter((registro) => registro.presente === true && registro.cuota === true && pagadas.has(registro.conquistador_id))
      .map(({ conquistador_id: id }) => ({ id, nombre_completo: nombres.get(id), fecha: pagadas.get(id) }));

    const valores = body.registros.map((registro) => {
      const presente = registro.presente === true;
      return [
        registro.conquistador_id,
        body.fecha,
        presente,
        presente && registro.biblia === true,
        presente && registro.cuota === true && !pagadas.has(registro.conquistador_id),
        presente && registro.panuelo === true,
        req.auth.userId
      ];
    });

    await conexion.query(
      `INSERT INTO asistencia (usuario_id, fecha, presente, biblia, cuota, panuelo, registrado_por)
       VALUES ?
       ON DUPLICATE KEY UPDATE
         presente = VALUES(presente),
         biblia = VALUES(biblia),
         cuota = VALUES(cuota),
         panuelo = VALUES(panuelo),
         registrado_por = VALUES(registrado_por)`,
      [valores]
    );

    await conexion.commit();
    transaccion = false;

    return res.json({
      mensaje: 'Asistencia guardada',
      fecha: body.fecha,
      guardados: valores.length,
      presentes: valores.filter((valor) => valor[2]).length,
      cuotas_repetidas: cuotasRepetidas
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

const ULTIMOS_SABADOS = 8;
const porcentaje = (parte, total) => (total > 0 ? Math.round((parte / total) * 100) : null);

/**
 * GET /api/consejero/asistencia?anio=AAAA
 * Lo que ve el consejero de su clase (sin poder cargar): el porcentaje del año de cada chico y de la clase,
 * los últimos sábados y cuántos viene faltando seguido. El porcentaje es sobre los sábados en que se le tomó
 * lista a ese chico, así no se perjudica a quien entró a mitad de año.
 */
const resumenDeMiClase = async (req, res) => {
  const actual = new Date().getFullYear();
  const anio = req.query.anio === undefined ? actual : Number(req.query.anio);
  if (!Number.isInteger(anio) || anio < 2000 || anio > actual + 1) {
    return res.status(400).json({ mensaje: 'El año no es válido' });
  }

  try {
    const clase = await claseDelConsejero(pool, req.auth.userId);
    const [chicos] = await pool.execute(
      `SELECT c.id, c.nombre_completo, un.id AS unidad_id, un.nombre AS unidad_nombre, ${FOTO_VERSION_SQL}
       FROM usuarios AS c
       LEFT JOIN fotos_perfil AS foto ON foto.usuario_id = c.id
       LEFT JOIN unidades AS un ON un.id = c.unidad_id
       WHERE c.clase_actual_id = ? AND c.rol = 'CONQUISTADOR' AND c.estado = 'ACTIVO'
       ORDER BY c.nombre_completo, c.id`,
      [clase.id]
    );

    const porChico = new Map(chicos.map((chico) => [chico.id, []]));
    if (chicos.length > 0) {
      const [registros] = await pool.query(
        `SELECT usuario_id, DATE_FORMAT(fecha, '%Y-%m-%d') AS fecha, presente
         FROM asistencia
         WHERE usuario_id IN (?) AND fecha BETWEEN ? AND ?
         ORDER BY fecha DESC`,
        [[...porChico.keys()], `${anio}-01-01`, `${anio}-12-31`]
      );
      for (const registro of registros) porChico.get(registro.usuario_id).push(registro);
    }

    let presentesClase = 0;
    let registrosClase = 0;
    const conquistadores = chicos.map((chico) => {
      const lista = porChico.get(chico.id);
      const presentes = lista.filter((dia) => dia.presente).length;
      presentesClase += presentes;
      registrosClase += lista.length;
      const primeraPresencia = lista.findIndex((dia) => dia.presente);
      return {
        id: chico.id,
        nombre_completo: chico.nombre_completo,
        foto_version: fotoVersion(chico),
        unidad: chico.unidad_id === null ? null : { id: chico.unidad_id, nombre: chico.unidad_nombre },
        presentes,
        sabados: lista.length,
        porcentaje: porcentaje(presentes, lista.length),
        faltas_seguidas: primeraPresencia === -1 ? lista.length : primeraPresencia,
        ultimos: lista.slice(0, ULTIMOS_SABADOS).reverse().map((dia) => ({ fecha: dia.fecha, presente: Boolean(dia.presente) }))
      };
    });

    const [[{ ultima }]] = await pool.execute(
      'SELECT DATE_FORMAT(MAX(fecha), \'%Y-%m-%d\') AS ultima FROM asistencia WHERE fecha BETWEEN ? AND ?',
      [`${anio}-01-01`, `${anio}-12-31`]
    );

    return res.json({
      anio,
      clase,
      ultima_fecha: ultima,
      porcentaje_clase: porcentaje(presentesClase, registrosClase),
      conquistadores
    });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ mensaje: error.message });
    console.error('Error en GET /api/consejero/asistencia:', error);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

module.exports = { obtenerAsistencia, guardarAsistencia, resumenDeMiClase };
