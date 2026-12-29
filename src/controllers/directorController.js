const pool = require('../config/db');
const { FOTO_VERSION_SQL, fotoVersion } = require('./fotoPerfilController');
const { hashPassword, generarContrasenaTemporal } = require('../utils/passwordHelper');

const crearError = (status, mensaje) => Object.assign(new Error(mensaje), { status });

const parsearIdOpcional = (valor) => {
  if (valor === undefined || valor === null || valor === '') return null;
  const numero = Number(valor);
  return Number.isSafeInteger(numero) && numero > 0 ? numero : NaN;
};

/**
 * GET /api/director/solicitudes
 * Solicitudes de registro pendientes, de la más vieja a la más nueva.
 */
const listarSolicitudes = async (req, res) => {
  try {
    const [filas] = await pool.execute(
      `SELECT
        s.id,
        s.nombre_completo,
        s.email,
        s.fecha_nacimiento,
        s.fecha_solicitud,
        c.id AS clase_id,
        c.nombre AS clase_nombre,
        c.color_insignia,
        u.id AS unidad_id,
        u.nombre AS unidad_nombre
      FROM solicitudes_registro AS s
      LEFT JOIN clases AS c ON c.id = s.clase_sugerida_id
      LEFT JOIN unidades AS u ON u.id = s.unidad_sugerida_id
      WHERE s.estado = 'PENDIENTE'
      ORDER BY s.fecha_solicitud ASC, s.id ASC`
    );

    return res.json({
      solicitudes: filas.map((fila) => ({
        id: fila.id,
        nombre_completo: fila.nombre_completo,
        email: fila.email,
        fecha_nacimiento: fila.fecha_nacimiento,
        fecha_solicitud: fila.fecha_solicitud,
        clase_sugerida: fila.clase_id === null
          ? null
          : { id: fila.clase_id, nombre: fila.clase_nombre, color_insignia: fila.color_insignia },
        unidad_sugerida: fila.unidad_id === null
          ? null
          : { id: fila.unidad_id, nombre: fila.unidad_nombre }
      }))
    });
  } catch (error) {
    console.error('Error en GET /api/director/solicitudes:', error);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

/**
 * GET /api/director/catalogo
 * Clases y unidades para elegir al aprobar una solicitud.
 */
const obtenerCatalogo = async (req, res) => {
  try {
    const [clases] = await pool.execute('SELECT id, nombre, color_insignia FROM clases ORDER BY id');
    const [unidades] = await pool.execute('SELECT id, nombre FROM unidades ORDER BY nombre');
    return res.json({ clases, unidades });
  } catch (error) {
    console.error('Error en GET /api/director/catalogo:', error);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

/**
 * PATCH /api/director/solicitudes/:id/responder
 * Body: { decision: 'APROBAR' | 'RECHAZAR', clase_id?, unidad_id? }
 * - APROBAR crea al conquistador con una contraseña temporal, que se devuelve una sola vez.
 * - RECHAZAR borra la solicitud, así la persona puede volver a pedir cuenta con el mismo correo.
 */
const responderSolicitud = async (req, res) => {
  const solicitudId = Number(req.params.id);
  if (!Number.isSafeInteger(solicitudId) || solicitudId < 1) {
    return res.status(400).json({ mensaje: 'El identificador de la solicitud no es válido' });
  }

  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  const decision = typeof body.decision === 'string' ? body.decision.toUpperCase() : '';
  if (!['APROBAR', 'RECHAZAR'].includes(decision)) {
    return res.status(400).json({ mensaje: 'La decisión debe ser APROBAR o RECHAZAR' });
  }

  const claseId = parsearIdOpcional(body.clase_id);
  const unidadId = parsearIdOpcional(body.unidad_id);
  if (Number.isNaN(claseId) || Number.isNaN(unidadId)) {
    return res.status(400).json({ mensaje: 'La clase y la unidad deben ser identificadores válidos' });
  }

  let connection;
  let transaccion = false;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    transaccion = true;

    const [solicitudes] = await connection.execute(
      `SELECT id, nombre_completo, email, fecha_nacimiento, clase_sugerida_id, unidad_sugerida_id
       FROM solicitudes_registro
       WHERE id = ? AND estado = 'PENDIENTE'
       FOR UPDATE`,
      [solicitudId]
    );
    if (solicitudes.length === 0) {
      throw crearError(404, 'La solicitud no existe o ya fue respondida');
    }
    const solicitud = solicitudes[0];

    if (decision === 'RECHAZAR') {
      await connection.execute('DELETE FROM solicitudes_registro WHERE id = ?', [solicitudId]);
      await connection.commit();
      transaccion = false;
      return res.json({ mensaje: 'Solicitud rechazada', solicitud_id: solicitudId });
    }

    const claseFinal = claseId ?? solicitud.clase_sugerida_id;
    const unidadFinal = body.unidad_id === undefined ? solicitud.unidad_sugerida_id : unidadId;
    if (claseFinal === null || claseFinal === undefined) {
      throw crearError(400, 'Elegí la clase del conquistador para aprobar la solicitud');
    }

    const [clases] = await connection.execute('SELECT id FROM clases WHERE id = ?', [claseFinal]);
    if (clases.length === 0) throw crearError(400, 'La clase elegida no existe');
    if (unidadFinal !== null && unidadFinal !== undefined) {
      const [unidades] = await connection.execute('SELECT id FROM unidades WHERE id = ?', [unidadFinal]);
      if (unidades.length === 0) throw crearError(400, 'La unidad elegida no existe');
    }

    const [existentes] = await connection.execute(
      'SELECT id FROM usuarios WHERE LOWER(email) = LOWER(?) LIMIT 1',
      [solicitud.email]
    );
    if (existentes.length > 0) {
      throw crearError(409, 'Ya existe una cuenta con ese correo');
    }

    const contrasenaTemporal = generarContrasenaTemporal();
    const [nuevo] = await connection.execute(
      `INSERT INTO usuarios
        (nombre_completo, email, password_hash, fecha_nacimiento, rol, unidad_id, clase_actual_id, estado)
       VALUES (?, ?, ?, ?, 'CONQUISTADOR', ?, ?, 'ACTIVO')`,
      [
        solicitud.nombre_completo,
        solicitud.email,
        await hashPassword(contrasenaTemporal),
        solicitud.fecha_nacimiento,
        unidadFinal ?? null,
        claseFinal
      ]
    );

    await connection.execute(
      "UPDATE solicitudes_registro SET estado = 'APROBADA' WHERE id = ?",
      [solicitudId]
    );

    await connection.commit();
    transaccion = false;

    return res.json({
      mensaje: 'Solicitud aprobada',
      usuario: {
        id: nuevo.insertId,
        nombre_completo: solicitud.nombre_completo,
        email: solicitud.email,
        clase_id: claseFinal,
        unidad_id: unidadFinal ?? null
      },
      contrasena_temporal: contrasenaTemporal
    });
  } catch (error) {
    if (connection && transaccion) {
      await connection.rollback().catch(() => {});
    }
    if (error.status) {
      return res.status(error.status).json({ mensaje: error.message });
    }
    console.error('Error en PATCH /api/director/solicitudes/:id/responder:', error);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  } finally {
    if (connection) connection.release();
  }
};

const promedio = (valores) => (valores.length
  ? Math.round(valores.reduce((suma, valor) => suma + valor, 0) / valores.length)
  : 0);

/**
 * GET /api/director/metricas
 * Resumen del club en tiempo real: totales, avance por unidad y por clase,
 * y asistencia de los últimos sábados cargados.
 */
const obtenerMetricas = async (req, res) => {
  try {
    // Avance de cada conquistador activo sobre los requisitos de su clase (regular y avanzada).
    const [conquistadores] = await pool.execute(
      `SELECT
        c.id, c.unidad_id, c.clase_actual_id,
        COUNT(DISTINCT r.id) AS total,
        COUNT(DISTINCT CASE WHEN p.id IS NOT NULL THEN r.id END) AS firmados
      FROM usuarios AS c
      LEFT JOIN cuadernillos AS b ON b.clase_id = c.clase_actual_id
      LEFT JOIN categorias_cuadernillo AS cat ON cat.cuadernillo_id = b.id
      LEFT JOIN requisitos AS r ON r.categoria_id = cat.id
      LEFT JOIN progreso_cuadernillo AS p ON p.requisito_id = r.id AND p.usuario_id = c.id
      WHERE c.rol = 'CONQUISTADOR' AND c.estado = 'ACTIVO'
      GROUP BY c.id, c.unidad_id, c.clase_actual_id`
    );
    const avances = conquistadores.map((fila) => ({
      unidadId: fila.unidad_id,
      claseId: fila.clase_actual_id,
      tieneRequisitos: Number(fila.total) > 0,
      porcentaje: Number(fila.total) > 0 ? Math.round((Number(fila.firmados) / Number(fila.total)) * 100) : 0
    }));

    const [unidades] = await pool.execute(
      `SELECT u.id, u.nombre,
        (SELECT GROUP_CONCAT(k.nombre_completo ORDER BY k.nombre_completo SEPARATOR ', ')
         FROM usuarios AS k
         WHERE k.unidad_id = u.id AND k.rol = 'CONSEJERO' AND k.estado = 'ACTIVO') AS consejeros
      FROM unidades AS u
      ORDER BY u.nombre`
    );
    const [clases] = await pool.execute(
      `SELECT cl.id, cl.nombre, cl.color_insignia,
        (SELECT COUNT(*) FROM cuadernillos AS b
         JOIN categorias_cuadernillo AS cat ON cat.cuadernillo_id = b.id
         JOIN requisitos AS r ON r.categoria_id = cat.id
         WHERE b.clase_id = cl.id) AS requisitos_cargados
      FROM clases AS cl
      ORDER BY cl.id`
    );

    const resumirGrupo = (lista) => {
      const conRequisitos = lista.filter((item) => item.tieneRequisitos);
      return {
        conquistadores: lista.length,
        avance_promedio: promedio(conRequisitos.map((item) => item.porcentaje)),
        con_requisitos: conRequisitos.length
      };
    };

    const [[contadores]] = await pool.execute(
      `SELECT
        (SELECT COUNT(*) FROM usuarios WHERE rol = 'CONSEJERO' AND estado = 'ACTIVO') AS consejeros,
        (SELECT COUNT(*) FROM solicitudes_registro WHERE estado = 'PENDIENTE') AS solicitudes_pendientes,
        (SELECT COUNT(DISTINCT eu.usuario_id) FROM especialidades_usuario AS eu
         JOIN usuarios AS u ON u.id = eu.usuario_id AND u.rol = 'CONQUISTADOR' AND u.estado = 'ACTIVO') AS con_especialidad,
        (SELECT COUNT(DISTINCT cc.usuario_id) FROM clases_completadas AS cc
         JOIN usuarios AS u ON u.id = cc.usuario_id AND u.rol = 'CONQUISTADOR' AND u.estado = 'ACTIVO'
         WHERE cc.anio = YEAR(CURDATE())) AS investidos_anio`
    );

    // Asistencia del año: de todos los registros de chicos activos, qué parte estuvo presente.
    const anio = new Date().getFullYear();
    const [[asistenciaAnio]] = await pool.execute(
      `SELECT COUNT(*) AS registros, COALESCE(SUM(a.presente), 0) AS presentes
       FROM asistencia AS a
       JOIN usuarios AS u ON u.id = a.usuario_id AND u.rol = 'CONQUISTADOR' AND u.estado = 'ACTIVO'
       WHERE a.fecha BETWEEN ? AND ?`,
      [`${anio}-01-01`, `${anio}-12-31`]
    );

    // Últimos 8 días con asistencia cargada, del más viejo al más nuevo.
    const [asistencia] = await pool.execute(
      `SELECT * FROM (
        SELECT DATE_FORMAT(a.fecha, '%Y-%m-%d') AS fecha,
          COUNT(*) AS registrados,
          SUM(a.presente) AS presentes,
          SUM(a.biblia) AS biblia,
          SUM(a.presente AND EXISTS (
            SELECT 1 FROM asistencia AS pago
            WHERE pago.usuario_id = a.usuario_id AND pago.cuota = TRUE
              AND pago.fecha BETWEEN DATE_FORMAT(a.fecha, '%Y-%m-01') AND a.fecha
          )) AS cuota,
          SUM(a.panuelo) AS panuelo
        FROM asistencia AS a
        JOIN usuarios AS u ON u.id = a.usuario_id AND u.rol = 'CONQUISTADOR' AND u.estado = 'ACTIVO'
        GROUP BY a.fecha
        ORDER BY a.fecha DESC
        LIMIT 8
      ) AS ultimas
      ORDER BY fecha ASC`
    );

    const totalConquistadores = avances.length;
    const sinUnidad = avances.filter((item) => item.unidadId === null);

    return res.json({
      totales: {
        conquistadores: totalConquistadores,
        consejeros: Number(contadores.consejeros),
        unidades: unidades.length,
        solicitudes_pendientes: Number(contadores.solicitudes_pendientes),
        avance_promedio: resumirGrupo(avances).avance_promedio,
        // Porcentajes sobre los conquistadores activos (null si todavía no hay con qué calcularlos).
        asistencia_anio: Number(asistenciaAnio.registros) > 0
          ? Math.round((Number(asistenciaAnio.presentes) / Number(asistenciaAnio.registros)) * 100)
          : null,
        con_especialidad: totalConquistadores > 0
          ? Math.round((Number(contadores.con_especialidad) / totalConquistadores) * 100)
          : null,
        investidos_anio: totalConquistadores > 0
          ? Math.round((Number(contadores.investidos_anio) / totalConquistadores) * 100)
          : null
      },
      por_unidad: [
        ...unidades.map((unidad) => ({
          id: unidad.id,
          nombre: unidad.nombre,
          consejeros: unidad.consejeros ? unidad.consejeros.split(', ') : [],
          ...resumirGrupo(avances.filter((item) => item.unidadId === unidad.id))
        })),
        ...(sinUnidad.length ? [{ id: null, nombre: 'Sin unidad', consejeros: [], ...resumirGrupo(sinUnidad) }] : [])
      ],
      por_clase: clases.map((clase) => ({
        id: clase.id,
        nombre: clase.nombre,
        color_insignia: clase.color_insignia,
        requisitos_cargados: Number(clase.requisitos_cargados),
        ...resumirGrupo(avances.filter((item) => item.claseId === clase.id))
      })),
      asistencia: asistencia.map((dia) => {
        const registrados = Number(dia.registrados);
        const presentes = Number(dia.presentes);
        const porcentajeDe = (valor) => (presentes ? Math.round((Number(valor) / presentes) * 100) : 0);
        return {
          fecha: dia.fecha,
          registrados,
          presentes,
          porcentaje_presentes: registrados ? Math.round((presentes / registrados) * 100) : 0,
          // Sobre los presentes: de los que vinieron, cuántos trajeron la Biblia o el pañuelo,
          // y cuántos ya tenían paga la cuota de ese mes (ese día o un sábado anterior).
          biblia: porcentajeDe(dia.biblia),
          cuota: porcentajeDe(dia.cuota),
          panuelo: porcentajeDe(dia.panuelo)
        };
      })
    });
  } catch (error) {
    console.error('Error en GET /api/director/metricas:', error);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

// La secretaría ya no es un rol: es un permiso que se le da a un consejero (es_secretario).
// La tesorería, lo mismo (es_tesorero). Cada permiso lo tiene un solo consejero activo a la vez.
const ROLES = ['CONQUISTADOR', 'CONSEJERO', 'DIRECTOR'];
const PERMISOS = [
  { campo: 'es_secretario', nombre: 'secretario', anterior: 'secretario_anterior' },
  { campo: 'es_tesorero', nombre: 'tesorero', anterior: 'tesorero_anterior' }
];
const ESTADOS = ['ACTIVO', 'INACTIVO'];

const usuarioPublico = (fila) => ({
  id: fila.id,
  nombre_completo: fila.nombre_completo,
  email: fila.email,
  fecha_nacimiento: fila.fecha_nacimiento,
  rol: fila.rol,
  es_secretario: fila.rol === 'CONSEJERO' && Number(fila.es_secretario) === 1,
  es_tesorero: fila.rol === 'CONSEJERO' && Number(fila.es_tesorero) === 1,
  estado: fila.estado,
  foto_version: fotoVersion(fila),
  unidad: fila.unidad_id === null ? null : { id: fila.unidad_id, nombre: fila.unidad_nombre },
  clase: fila.clase_id === null ? null : { id: fila.clase_id, nombre: fila.clase_nombre, color_insignia: fila.color_insignia }
});

const CONSULTA_USUARIOS = `
  SELECT u.id, u.nombre_completo, u.email, u.fecha_nacimiento, u.rol, u.es_secretario, u.es_tesorero, u.estado,
    un.id AS unidad_id, un.nombre AS unidad_nombre,
    cl.id AS clase_id, cl.nombre AS clase_nombre, cl.color_insignia,
    ${FOTO_VERSION_SQL}
  FROM usuarios AS u
  LEFT JOIN fotos_perfil AS foto ON foto.usuario_id = u.id
  LEFT JOIN unidades AS un ON un.id = u.unidad_id
  LEFT JOIN clases AS cl ON cl.id = u.clase_actual_id`;

/**
 * GET /api/director/usuarios
 * Todo el personal y los conquistadores del club, activos e inactivos.
 */
const listarUsuarios = async (req, res) => {
  try {
    const [filas] = await pool.execute(
      `${CONSULTA_USUARIOS}
       ORDER BY FIELD(u.rol, 'DIRECTOR', 'CONSEJERO', 'CONQUISTADOR'), u.es_secretario DESC, u.es_tesorero DESC, u.nombre_completo, u.id`
    );
    return res.json({ usuarios: filas.map(usuarioPublico) });
  } catch (error) {
    console.error('Error en GET /api/director/usuarios:', error);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

/** Fecha AAAA-MM-DD válida y que no sea futura. */
const esFechaPasada = (valor) => {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const fecha = new Date(`${valor}T00:00:00.000Z`);
  return !Number.isNaN(fecha.getTime())
    && fecha.toISOString().slice(0, 10) === valor
    && valor <= new Date().toISOString().slice(0, 10);
};

/**
 * POST /api/director/usuarios
 * Body: { nombre_completo, email, rol, fecha_nacimiento?, unidad_id?, clase_id? }
 * La dirección da de alta a alguien directamente (por ejemplo, un consejero, que no puede pedir
 * cuenta porque el formulario es para chicos de 10 a 15). Devuelve una contraseña temporal,
 * que se muestra una sola vez. Un conquistador necesita su clase.
 */
const crearUsuario = async (req, res) => {
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  const nombre = typeof body.nombre_completo === 'string' ? body.nombre_completo.trim().replace(/\s+/g, ' ') : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const rol = typeof body.rol === 'string' ? body.rol.toUpperCase() : '';
  const fechaNacimiento = body.fecha_nacimiento === undefined || body.fecha_nacimiento === null || body.fecha_nacimiento === ''
    ? null
    : body.fecha_nacimiento;
  const unidadId = parsearIdOpcional(body.unidad_id);
  const claseId = parsearIdOpcional(body.clase_id);

  if (!nombre || nombre.length > 150) {
    return res.status(400).json({ mensaje: 'El nombre completo es obligatorio y debe tener hasta 150 caracteres' });
  }
  if (!email || email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ mensaje: 'Ingresá un correo válido de hasta 150 caracteres' });
  }
  if (!ROLES.includes(rol)) {
    return res.status(400).json({ mensaje: 'Elegí el rol: conquistador, consejero o dirección' });
  }
  if (fechaNacimiento !== null && !esFechaPasada(fechaNacimiento)) {
    return res.status(400).json({ mensaje: 'La fecha de nacimiento debe ser válida y no futura (AAAA-MM-DD)' });
  }
  if (Number.isNaN(unidadId) || Number.isNaN(claseId)) {
    return res.status(400).json({ mensaje: 'La unidad y la clase deben ser identificadores válidos' });
  }
  if (rol === 'CONQUISTADOR' && claseId === null) {
    return res.status(400).json({ mensaje: 'Elegí la clase del conquistador' });
  }
  // La dirección no guía una clase.
  const claseFinal = rol === 'DIRECTOR' ? null : claseId;

  try {
    const [repetidos] = await pool.execute(
      `SELECT 'usuario' AS origen FROM usuarios WHERE LOWER(email) = ?
       UNION ALL
       SELECT 'solicitud' FROM solicitudes_registro WHERE LOWER(email) = ? AND estado = 'PENDIENTE'
       LIMIT 1`,
      [email, email]
    );
    if (repetidos.length > 0) {
      return res.status(409).json({
        mensaje: repetidos[0].origen === 'usuario'
          ? 'Ya hay una cuenta con ese correo'
          : 'Ese correo tiene una solicitud pendiente: aprobala desde Solicitudes'
      });
    }
    if (unidadId !== null) {
      const [unidades] = await pool.execute('SELECT id FROM unidades WHERE id = ?', [unidadId]);
      if (unidades.length === 0) return res.status(400).json({ mensaje: 'La unidad elegida no existe' });
    }
    if (claseFinal !== null) {
      const [clases] = await pool.execute('SELECT id FROM clases WHERE id = ?', [claseFinal]);
      if (clases.length === 0) return res.status(400).json({ mensaje: 'La clase elegida no existe' });
    }

    const contrasenaTemporal = generarContrasenaTemporal();
    const [nuevo] = await pool.execute(
      `INSERT INTO usuarios
        (nombre_completo, email, password_hash, fecha_nacimiento, rol, unidad_id, clase_actual_id, estado)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'ACTIVO')`,
      [nombre, email, await hashPassword(contrasenaTemporal), fechaNacimiento, rol, unidadId, claseFinal]
    );
    const [creado] = await pool.execute(`${CONSULTA_USUARIOS} WHERE u.id = ?`, [nuevo.insertId]);
    res.set('Cache-Control', 'no-store');
    return res.status(201).json({
      mensaje: 'Usuario creado',
      usuario: usuarioPublico(creado[0]),
      contrasena_temporal: contrasenaTemporal
    });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') return res.status(409).json({ mensaje: 'Ya hay una cuenta con ese correo' });
    console.error('Error en POST /api/director/usuarios:', error);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

/**
 * PATCH /api/director/usuarios/:id
 * Body (todos opcionales): { rol, unidad_id, clase_id, estado, es_secretario, es_tesorero }
 * Cambia el rol, la unidad, la clase o el estado de un integrante, o le da o le saca el permiso
 * de secretario o de tesorero. Cada permiso lo tiene un solo consejero activo: al dárselo a uno se le
 * saca al anterior, y se pierde al dejar de ser consejero o al darse de baja. Secretario y tesorero
 * tienen que ser personas distintas.
 * No permite cambiarse el propio rol ni darse de baja, para no quedar afuera.
 * Al pasar a INACTIVO se cierran sus sesiones abiertas.
 */
const editarUsuario = async (req, res) => {
  const usuarioId = Number(req.params.id);
  if (!Number.isSafeInteger(usuarioId) || usuarioId < 1) {
    return res.status(400).json({ mensaje: 'El identificador del usuario no es válido' });
  }
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  const permitidos = ['rol', 'unidad_id', 'clase_id', 'estado', ...PERMISOS.map((permiso) => permiso.campo)];
  if (Object.keys(body).length === 0 || Object.keys(body).some((campo) => !permitidos.includes(campo))) {
    return res.status(400).json({ mensaje: 'Indicá qué cambiar: rol, unidad_id, clase_id, estado, es_secretario o es_tesorero' });
  }
  const permisoMalo = PERMISOS.find((permiso) => body[permiso.campo] !== undefined && typeof body[permiso.campo] !== 'boolean');
  if (permisoMalo) {
    return res.status(400).json({ mensaje: `${permisoMalo.campo} tiene que ser true o false` });
  }
  if (body.rol !== undefined && !ROLES.includes(body.rol)) {
    return res.status(400).json({ mensaje: 'El rol no es válido' });
  }
  if (body.estado !== undefined && !ESTADOS.includes(body.estado)) {
    return res.status(400).json({ mensaje: 'El estado debe ser ACTIVO o INACTIVO' });
  }
  const unidadId = body.unidad_id === undefined ? undefined : parsearIdOpcional(body.unidad_id);
  const claseId = body.clase_id === undefined ? undefined : parsearIdOpcional(body.clase_id);
  if (Number.isNaN(unidadId) || Number.isNaN(claseId)) {
    return res.status(400).json({ mensaje: 'La unidad y la clase deben ser identificadores válidos' });
  }

  const esUnoMismo = usuarioId === req.auth.userId;
  if (esUnoMismo && ((body.rol !== undefined && body.rol !== req.auth.rol) || body.estado === 'INACTIVO')) {
    return res.status(409).json({ mensaje: 'No podés cambiar tu propio rol ni darte de baja' });
  }

  let conexion;
  let transaccion = false;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();
    transaccion = true;

    const [usuarios] = await conexion.execute('SELECT id, rol, estado, es_secretario, es_tesorero FROM usuarios WHERE id = ? FOR UPDATE', [usuarioId]);
    if (usuarios.length === 0) throw crearError(404, 'No encontramos ese usuario');
    const rolFinal = body.rol ?? usuarios[0].rol;
    const estadoFinal = body.estado ?? usuarios[0].estado;
    const sigueSiendoConsejeroActivo = rolFinal === 'CONSEJERO' && estadoFinal === 'ACTIVO';
    const permisoImposible = PERMISOS.find((permiso) => body[permiso.campo] === true && !sigueSiendoConsejeroActivo);
    if (permisoImposible) {
      throw crearError(409, `Solo un consejero activo puede ser ${permisoImposible.nombre}`);
    }
    // Secretario y tesorero son personas distintas: un consejero no puede quedar con los dos.
    const conPermiso = (permiso) => sigueSiendoConsejeroActivo
      && (body[permiso.campo] ?? Number(usuarios[0][permiso.campo]) === 1);
    if (PERMISOS.every(conPermiso)) {
      throw crearError(409, 'El secretario y el tesorero tienen que ser personas distintas');
    }

    if (unidadId) {
      const [unidades] = await conexion.execute('SELECT id FROM unidades WHERE id = ?', [unidadId]);
      if (unidades.length === 0) throw crearError(400, 'La unidad elegida no existe');
    }
    if (claseId) {
      const [clases] = await conexion.execute('SELECT id FROM clases WHERE id = ?', [claseId]);
      if (clases.length === 0) throw crearError(400, 'La clase elegida no existe');
    }

    const cambios = [];
    const valores = [];
    if (body.rol !== undefined) { cambios.push('rol = ?'); valores.push(body.rol); }
    if (unidadId !== undefined) { cambios.push('unidad_id = ?'); valores.push(unidadId); }
    if (claseId !== undefined) { cambios.push('clase_actual_id = ?'); valores.push(claseId); }
    if (body.estado !== undefined) { cambios.push('estado = ?'); valores.push(body.estado); }
    // Los permisos se pierden al dejar de ser consejero activo. Uno solo a la vez por permiso:
    // al nombrar a uno, el anterior deja de serlo.
    const anteriores = {};
    for (const permiso of PERMISOS) {
      const final = conPermiso(permiso);
      cambios.push(`${permiso.campo} = ?`);
      valores.push(final ? 1 : 0);
      anteriores[permiso.anterior] = null;
      if (body[permiso.campo] === true) {
        const [otros] = await conexion.execute(
          `SELECT id, nombre_completo FROM usuarios WHERE ${permiso.campo} = 1 AND id <> ? FOR UPDATE`,
          [usuarioId]
        );
        if (otros.length > 0) {
          anteriores[permiso.anterior] = { id: otros[0].id, nombre_completo: otros[0].nombre_completo };
          await conexion.execute(`UPDATE usuarios SET ${permiso.campo} = 0 WHERE ${permiso.campo} = 1 AND id <> ?`, [usuarioId]);
        }
      }
    }
    await conexion.execute(`UPDATE usuarios SET ${cambios.join(', ')} WHERE id = ?`, [...valores, usuarioId]);

    if (body.estado === 'INACTIVO') {
      await conexion.execute(
        'UPDATE sesiones SET revocada_en = UTC_TIMESTAMP(3) WHERE usuario_id = ? AND revocada_en IS NULL',
        [usuarioId]
      );
    }

    const [actualizado] = await conexion.execute(`${CONSULTA_USUARIOS} WHERE u.id = ?`, [usuarioId]);
    await conexion.commit();
    transaccion = false;
    return res.json({ mensaje: 'Usuario actualizado', usuario: usuarioPublico(actualizado[0]), ...anteriores });
  } catch (error) {
    if (conexion && transaccion) await conexion.rollback().catch(() => {});
    if (error.status) return res.status(error.status).json({ mensaje: error.message });
    console.error('Error en PATCH /api/director/usuarios/:id:', error);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  } finally {
    if (conexion) conexion.release();
  }
};

/**
 * DELETE /api/director/usuarios/:id
 * Da de baja a un integrante (queda INACTIVO, no se borran sus datos).
 */
const darDeBajaUsuario = (req, res) => {
  req.body = { estado: 'INACTIVO' };
  return editarUsuario(req, res);
};

/**
 * DELETE /api/director/usuarios/:id/permanente
 * Elimina para siempre a un integrante que ya está dado de baja: su cuenta, foto, planilla
 * médica, avance del cuadernillo, especialidades y asistencia. Lo que hizo por otros (firmas,
 * avisos, asistencia que tomó) queda, sin su nombre. Su correo queda libre para pedir cuenta nueva.
 */
const eliminarUsuario = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) {
    return res.status(400).json({ mensaje: 'El identificador del usuario no es válido' });
  }
  if (id === req.auth.userId) {
    return res.status(409).json({ mensaje: 'No podés eliminar tu propia cuenta' });
  }

  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const [filas] = await connection.execute(
      'SELECT id, nombre_completo, estado FROM usuarios WHERE id = ? FOR UPDATE',
      [id]
    );
    if (filas.length === 0) throw crearError(404, 'No encontramos a ese integrante');
    if (filas[0].estado !== 'INACTIVO') {
      throw crearError(409, 'Primero dalo de baja; después lo podés eliminar');
    }
    // Las tablas que dependen del usuario se borran en cascada o quedan sin autor (ver init.sql).
    await connection.execute('DELETE FROM usuarios WHERE id = ?', [id]);
    await connection.commit();
    return res.json({ mensaje: 'Integrante eliminado', id });
  } catch (error) {
    if (connection) await connection.rollback();
    if (error.status) return res.status(error.status).json({ mensaje: error.message });
    console.error('Error en DELETE /api/director/usuarios/:id/permanente:', error);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  } finally {
    if (connection) connection.release();
  }
};

module.exports = {
  eliminarUsuario,
  listarSolicitudes,
  obtenerCatalogo,
  responderSolicitud,
  obtenerMetricas,
  listarUsuarios,
  crearUsuario,
  editarUsuario,
  darDeBajaUsuario
};
