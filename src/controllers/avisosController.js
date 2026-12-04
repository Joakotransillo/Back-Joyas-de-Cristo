const pool = require('../config/db');

const MAX_TITULO = 150;
const MAX_CONTENIDO = 2000;
// El tablón muestra los más recientes; los conquistadores ven los últimos 5 en su inicio.
const LIMITE_LISTADO = 50;

const crearError = (status, mensaje) => Object.assign(new Error(mensaje), { status });

const responderError = (res, error, ruta) => {
  if (error.status) return res.status(error.status).json({ mensaje: error.message });
  console.error(`Error en ${ruta}:`, error);
  return res.status(500).json({ mensaje: 'Error interno del servidor' });
};

// Unidad del consejero autenticado. Sin unidad no tiene tablón.
const unidadDelConsejero = async (consejeroId) => {
  const [filas] = await pool.execute(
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

const avisoPublico = (fila, consejeroId) => ({
  id: fila.id,
  titulo: fila.titulo,
  contenido: fila.contenido,
  fecha_publicacion: fila.fecha_publicacion,
  autor: fila.autor_id === null ? null : { id: fila.autor_id, nombre_completo: fila.autor_nombre },
  propio: fila.autor_id === consejeroId
});

const CONSULTA_AVISOS = `
  SELECT aviso.id, aviso.titulo, aviso.contenido, aviso.fecha_publicacion,
    aviso.autor_id, autor.nombre_completo AS autor_nombre
  FROM avisos AS aviso
  LEFT JOIN usuarios AS autor ON autor.id = aviso.autor_id`;

/**
 * GET /api/consejero/anuncios
 * Los avisos publicados en el tablón de la unidad del consejero, del más nuevo al más viejo.
 */
const listarAvisos = async (req, res) => {
  try {
    const unidad = await unidadDelConsejero(req.auth.userId);
    const [filas] = await pool.execute(
      `${CONSULTA_AVISOS}
       WHERE aviso.unidad_id = ?
       ORDER BY aviso.fecha_publicacion DESC, aviso.id DESC
       LIMIT ${LIMITE_LISTADO}`,
      [unidad.id]
    );
    return res.json({ unidad, avisos: filas.map((fila) => avisoPublico(fila, req.auth.userId)) });
  } catch (error) {
    return responderError(res, error, 'GET /api/consejero/anuncios');
  }
};

/**
 * POST /api/consejero/anuncios
 * Cuerpo: { titulo, contenido }. Publica un aviso en el tablón de la unidad del consejero.
 */
const publicarAviso = async (req, res) => {
  const body = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : null;
  if (!body || Object.keys(body).some((campo) => !['titulo', 'contenido'].includes(campo))) {
    return res.status(400).json({ mensaje: 'Enviá solo titulo y contenido' });
  }

  const titulo = typeof body.titulo === 'string' ? body.titulo.trim() : '';
  const contenido = body.contenido === undefined || body.contenido === null
    ? ''
    : (typeof body.contenido === 'string' ? body.contenido.trim() : null);

  if (!titulo || titulo.length > MAX_TITULO) {
    return res.status(400).json({ mensaje: `El título es obligatorio y puede tener hasta ${MAX_TITULO} caracteres` });
  }
  if (contenido === null || contenido.length > MAX_CONTENIDO) {
    return res.status(400).json({ mensaje: `El mensaje puede tener hasta ${MAX_CONTENIDO} caracteres` });
  }

  try {
    const unidad = await unidadDelConsejero(req.auth.userId);
    const [resultado] = await pool.execute(
      'INSERT INTO avisos (titulo, contenido, unidad_id, autor_id) VALUES (?, ?, ?, ?)',
      [titulo, contenido, unidad.id, req.auth.userId]
    );
    const [filas] = await pool.execute(`${CONSULTA_AVISOS} WHERE aviso.id = ?`, [resultado.insertId]);
    return res.status(201).json({ mensaje: 'Aviso publicado', aviso: avisoPublico(filas[0], req.auth.userId) });
  } catch (error) {
    return responderError(res, error, 'POST /api/consejero/anuncios');
  }
};

/**
 * DELETE /api/consejero/anuncios/:id
 * Saca un aviso del tablón. Cualquier consejero de la unidad puede hacerlo,
 * porque el tablón es compartido.
 */
const borrarAviso = async (req, res) => {
  const avisoId = /^\d+$/.test(req.params.id) ? Number(req.params.id) : NaN;
  if (!Number.isSafeInteger(avisoId) || avisoId <= 0) {
    return res.status(400).json({ mensaje: 'El identificador del aviso no es válido' });
  }

  try {
    const unidad = await unidadDelConsejero(req.auth.userId);
    const [resultado] = await pool.execute(
      'DELETE FROM avisos WHERE id = ? AND unidad_id = ?',
      [avisoId, unidad.id]
    );
    if (resultado.affectedRows === 0) {
      return res.status(404).json({ mensaje: 'No encontramos ese aviso en el tablón de tu unidad' });
    }
    return res.json({ mensaje: 'Aviso eliminado' });
  } catch (error) {
    return responderError(res, error, 'DELETE /api/consejero/anuncios/:id');
  }
};

module.exports = { listarAvisos, publicarAviso, borrarAviso, MAX_TITULO, MAX_CONTENIDO };
