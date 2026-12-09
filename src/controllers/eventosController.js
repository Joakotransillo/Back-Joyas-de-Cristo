const pool = require('../config/db');

// Eventos del club (salidas, campamentos, reuniones). Los carga el secretario (la dirección, solo mientras
// no haya secretario); consejeros y dirección los ven en el calendario.
// Las fechas viajan como hora de Argentina, "AAAA-MM-DDTHH:MM", sin zona.

const ESTADOS = new Set(['BORRADOR', 'PUBLICADO', 'CANCELADO']);
const CAMPOS = ['titulo', 'descripcion', 'fecha_inicio', 'fecha_fin', 'lugar', 'unidad_id', 'solo_personal', 'estado'];
const TITULO_MAXIMO = 150;
const LUGAR_MAXIMO = 180;
const DESCRIPCION_MAXIMA = 2000;
const RANGO_MAXIMO_DIAS = 400;
const ZONA_DEL_CLUB = 'America/Argentina/Buenos_Aires';

const crearError = (status, mensaje) => Object.assign(new Error(mensaje), { status });

const parsearId = (valor) => {
  const id = Number(valor);
  return /^\d+$/.test(String(valor)) && Number.isSafeInteger(id) && id > 0 ? id : null;
};

/** Ahora en la hora del club, "AAAA-MM-DD HH:MM:SS" (el servidor puede estar en otra zona). */
const ahoraEnElClub = () => new Intl.DateTimeFormat('sv-SE', {
  timeZone: ZONA_DEL_CLUB,
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
}).format(new Date());

/** Hoy en la hora del club, "AAAA-MM-DD". */
const hoyEnElClub = () => ahoraEnElClub().slice(0, 10);

const secretarioActual = async () => {
  const [filas] = await pool.execute(
    "SELECT id, nombre_completo FROM usuarios WHERE es_secretario = 1 AND rol = 'CONSEJERO' AND estado = 'ACTIVO' LIMIT 1"
  );
  return filas[0] || null;
};

/** Cargar, editar o borrar eventos: el secretario; la dirección solo mientras no haya secretario. */
const puedeCargarEventos = async (auth, secretario) => {
  if (auth?.esSecretario) return true;
  if (auth?.rol !== 'DIRECTOR') return false;
  return (secretario === undefined ? await secretarioActual() : secretario) === null;
};

/** Va después de requireAuth. */
const requireCargarEventos = async (req, res, next) => {
  try {
    if (await puedeCargarEventos(req.auth)) return next();
    return res.status(403).json({
      mensaje: req.auth?.rol === 'DIRECTOR'
        ? 'Los eventos los carga el secretario. Vos podés verlos.'
        : 'Solo el secretario puede cargar eventos'
    });
  } catch (error) {
    console.error('Error al validar el permiso de eventos:', error);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const esFechaReal = (texto) => {
  const fecha = new Date(texto.slice(0, 10) + 'T12:00:00Z');
  return !Number.isNaN(fecha.getTime()) && fecha.toISOString().slice(0, 10) === texto.slice(0, 10);
};

/** "AAAA-MM-DDTHH:MM" (o con espacio) → "AAAA-MM-DD HH:MM:00" para MySQL, o null si no es válida. */
const leerFechaHora = (valor) => {
  if (typeof valor !== 'string') return null;
  const coincide = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(:\d{2})?$/.exec(valor.trim());
  if (!coincide || !esFechaReal(coincide[1])) return null;
  const [, dia, hora, minuto] = coincide;
  if (Number(hora) > 23 || Number(minuto) > 59) return null;
  if (dia < '2000-01-01' || dia > '2100-12-31') return null;
  return `${dia} ${hora}:${minuto}:00`;
};

const leerDia = (valor) => (typeof valor === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(valor) && esFechaReal(valor) ? valor : null);

/** "2026-12-13 09:00:00" → "2026-12-13T09:00" */
const aFechaHora = (valor) => (valor ? String(valor).replace(' ', 'T').slice(0, 16) : null);

const limpiarLinea = (valor) => (typeof valor === 'string' ? valor.replace(/\s+/g, ' ').trim() : null);
const limpiarTexto = (valor) => (typeof valor === 'string' ? valor.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim() : null);

/** Valida un alta (todos los campos obligatorios) o una edición (los que vengan). */
const leerEvento = async (body, { parcial, anterior }) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw crearError(400, 'Enviá los datos del evento');
  const extra = Object.keys(body).find((campo) => !CAMPOS.includes(campo));
  if (extra) throw crearError(400, `El campo ${extra} no corresponde`);

  const datos = {};
  if (!parcial || body.titulo !== undefined) {
    const titulo = limpiarLinea(body.titulo);
    if (!titulo) throw crearError(400, 'Escribí el nombre del evento');
    if (titulo.length > TITULO_MAXIMO) throw crearError(400, `El nombre puede tener hasta ${TITULO_MAXIMO} caracteres`);
    datos.titulo = titulo;
  }
  if (body.descripcion !== undefined) {
    if (body.descripcion !== null && typeof body.descripcion !== 'string') throw crearError(400, 'La descripción tiene que ser texto');
    const descripcion = limpiarTexto(body.descripcion) || null;
    if (descripcion && descripcion.length > DESCRIPCION_MAXIMA) {
      throw crearError(400, `La descripción puede tener hasta ${DESCRIPCION_MAXIMA} caracteres`);
    }
    datos.descripcion = descripcion;
  }
  if (body.lugar !== undefined) {
    if (body.lugar !== null && typeof body.lugar !== 'string') throw crearError(400, 'El lugar tiene que ser texto');
    const lugar = limpiarLinea(body.lugar) || null;
    if (lugar && lugar.length > LUGAR_MAXIMO) throw crearError(400, `El lugar puede tener hasta ${LUGAR_MAXIMO} caracteres`);
    datos.lugar = lugar;
  }
  if (!parcial || body.fecha_inicio !== undefined) {
    const inicio = leerFechaHora(body.fecha_inicio);
    if (!inicio) throw crearError(400, 'La fecha y hora de inicio no son válidas');
    datos.fecha_inicio = inicio;
  }
  if (body.fecha_fin !== undefined) {
    if (body.fecha_fin === null || body.fecha_fin === '') {
      datos.fecha_fin = null;
    } else {
      const fin = leerFechaHora(body.fecha_fin);
      if (!fin) throw crearError(400, 'La fecha y hora de fin no son válidas');
      datos.fecha_fin = fin;
    }
  }
  if (body.unidad_id !== undefined) {
    if (body.unidad_id === null) {
      datos.unidad_id = null;
    } else {
      if (!Number.isSafeInteger(body.unidad_id) || body.unidad_id <= 0) throw crearError(400, 'unidad_id debe ser un entero positivo o null');
      const [unidades] = await pool.execute('SELECT id FROM unidades WHERE id = ?', [body.unidad_id]);
      if (unidades.length === 0) throw crearError(404, 'No existe esa unidad');
      datos.unidad_id = body.unidad_id;
    }
  }
  if (body.solo_personal !== undefined) {
    if (typeof body.solo_personal !== 'boolean') throw crearError(400, 'solo_personal tiene que ser true o false');
    datos.solo_personal = body.solo_personal ? 1 : 0;
  }
  if (body.estado !== undefined) {
    if (!ESTADOS.has(body.estado)) throw crearError(400, 'El estado tiene que ser BORRADOR, PUBLICADO o CANCELADO');
    datos.estado = body.estado;
  }

  // El fin no puede quedar antes del inicio, tomando lo que ya tenía el evento si no se cambia.
  const inicio = datos.fecha_inicio ?? anterior?.fecha_inicio;
  const fin = datos.fecha_fin !== undefined ? datos.fecha_fin : anterior?.fecha_fin;
  if (inicio && fin && fin < inicio) throw crearError(400, 'El fin no puede ser antes del inicio');

  if (parcial && Object.keys(datos).length === 0) throw crearError(400, 'No hay cambios para guardar');
  return datos;
};

const SELECT_EVENTO = `
  SELECT e.id, e.titulo, e.descripcion, e.fecha_inicio, e.fecha_fin, e.lugar, e.estado, e.solo_personal,
    e.unidad_id, un.nombre AS unidad_nombre, autor.nombre_completo AS autor_nombre, e.actualizado_en
  FROM eventos AS e
  LEFT JOIN unidades AS un ON un.id = e.unidad_id
  LEFT JOIN usuarios AS autor ON autor.id = e.autor_id`;

const formatear = (fila) => ({
  id: fila.id,
  titulo: fila.titulo,
  descripcion: fila.descripcion,
  fecha_inicio: aFechaHora(fila.fecha_inicio),
  fecha_fin: aFechaHora(fila.fecha_fin),
  lugar: fila.lugar,
  estado: fila.estado,
  solo_personal: Boolean(fila.solo_personal),
  unidad: fila.unidad_id === null ? null : { id: fila.unidad_id, nombre: fila.unidad_nombre },
  autor_nombre: fila.autor_nombre,
  actualizado_en: fila.actualizado_en
});

const responderError = (res, error, ruta) => {
  if (error.status) return res.status(error.status).json({ mensaje: error.message });
  console.error(`Error en ${ruta}:`, error);
  return res.status(500).json({ mensaje: 'Error interno del servidor' });
};

/**
 * GET /api/eventos?desde=AAAA-MM-DD&hasta=AAAA-MM-DD
 * Los eventos que caen en el rango (también los que empezaron antes y siguen), por fecha.
 * Sin rango, los próximos (desde hoy) hasta dentro de un año. Los borradores los ven la dirección y el secretario.
 * También dice quién es el secretario y si quien pide puede cargar eventos.
 */
const listarEventos = async (req, res) => {
  const desde = req.query.desde === undefined ? hoyEnElClub() : leerDia(req.query.desde);
  let hasta = req.query.hasta === undefined ? null : leerDia(req.query.hasta);
  if (!desde || (req.query.hasta !== undefined && !hasta)) {
    return res.status(400).json({ mensaje: 'desde y hasta tienen que tener la forma AAAA-MM-DD' });
  }
  if (!hasta) {
    const fin = new Date(desde + 'T12:00:00Z');
    fin.setUTCDate(fin.getUTCDate() + 365);
    hasta = fin.toISOString().slice(0, 10);
  }
  const dias = (new Date(hasta + 'T12:00:00Z') - new Date(desde + 'T12:00:00Z')) / 86400000;
  if (dias < 0) return res.status(400).json({ mensaje: 'hasta no puede ser antes que desde' });
  if (dias > RANGO_MAXIMO_DIAS) return res.status(400).json({ mensaje: `El rango puede ser de hasta ${RANGO_MAXIMO_DIAS} días` });

  const verBorradores = req.auth.rol === 'DIRECTOR' || req.auth.esSecretario;
  try {
    const secretario = await secretarioActual();
    const [filas] = await pool.execute(
      `${SELECT_EVENTO}
       WHERE e.fecha_inicio <= ?
         AND COALESCE(e.fecha_fin, e.fecha_inicio) >= ?
         ${verBorradores ? '' : "AND e.estado <> 'BORRADOR'"}
       ORDER BY e.fecha_inicio, e.id`,
      [`${hasta} 23:59:59`, `${desde} 00:00:00`]
    );
    res.set('Cache-Control', 'no-store');
    return res.json({
      desde,
      hasta,
      hoy: hoyEnElClub(),
      secretario,
      puede_cargar: await puedeCargarEventos(req.auth, secretario),
      eventos: filas.map(formatear)
    });
  } catch (error) {
    return responderError(res, error, 'GET /api/eventos');
  }
};

/** POST /api/eventos */
const crearEvento = async (req, res) => {
  try {
    const datos = await leerEvento(req.body, { parcial: false });
    const [resultado] = await pool.execute(
      `INSERT INTO eventos (titulo, descripcion, fecha_inicio, fecha_fin, lugar, unidad_id, solo_personal, estado, autor_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        datos.titulo,
        datos.descripcion ?? null,
        datos.fecha_inicio,
        datos.fecha_fin ?? null,
        datos.lugar ?? null,
        datos.unidad_id ?? null,
        datos.solo_personal ?? 0,
        datos.estado ?? 'PUBLICADO',
        req.auth.userId
      ]
    );
    const [filas] = await pool.execute(`${SELECT_EVENTO} WHERE e.id = ?`, [resultado.insertId]);
    return res.status(201).json({ mensaje: 'Evento creado', evento: formatear(filas[0]) });
  } catch (error) {
    return responderError(res, error, 'POST /api/eventos');
  }
};

/** PATCH /api/eventos/:id — cualquiera de los campos; también para publicar o cancelar. */
const editarEvento = async (req, res) => {
  const id = parsearId(req.params.id);
  if (!id) return res.status(400).json({ mensaje: 'El identificador del evento no es válido' });

  try {
    const [anteriores] = await pool.execute('SELECT fecha_inicio, fecha_fin FROM eventos WHERE id = ?', [id]);
    if (anteriores.length === 0) throw crearError(404, 'No encontramos ese evento');
    const datos = await leerEvento(req.body, { parcial: true, anterior: anteriores[0] });
    const campos = Object.keys(datos);
    await pool.execute(
      `UPDATE eventos SET ${campos.map((campo) => `${campo} = ?`).join(', ')} WHERE id = ?`,
      [...campos.map((campo) => datos[campo]), id]
    );
    const [filas] = await pool.execute(`${SELECT_EVENTO} WHERE e.id = ?`, [id]);
    return res.json({ mensaje: 'Evento actualizado', evento: formatear(filas[0]) });
  } catch (error) {
    return responderError(res, error, 'PATCH /api/eventos/:id');
  }
};

/** DELETE /api/eventos/:id */
const borrarEvento = async (req, res) => {
  const id = parsearId(req.params.id);
  if (!id) return res.status(400).json({ mensaje: 'El identificador del evento no es válido' });

  try {
    const [resultado] = await pool.execute('DELETE FROM eventos WHERE id = ?', [id]);
    if (resultado.affectedRows === 0) return res.status(404).json({ mensaje: 'No encontramos ese evento' });
    return res.json({ mensaje: 'Evento borrado' });
  } catch (error) {
    return responderError(res, error, 'DELETE /api/eventos/:id');
  }
};

module.exports = { listarEventos, crearEvento, editarEvento, borrarEvento, requireCargarEventos, ahoraEnElClub, hoyEnElClub };
