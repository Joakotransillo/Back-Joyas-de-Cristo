const pool = require('../config/db');

// El front achica la foto a 320x320 antes de subirla (unos 20-40 KB). El tope deja margen
// sin permitir que alguien llene la base con imágenes grandes.
const TAMANO_MAXIMO = 300 * 1024;

// Versión de la foto (milisegundos de la última subida), o null si no tiene.
// El front la usa para saber si tiene que volver a pedir la imagen.
// Uso: SELECT ..., ${FOTO_VERSION_SQL} FROM usuarios AS u LEFT JOIN fotos_perfil AS foto ON foto.usuario_id = u.id
const FOTO_VERSION_SQL = 'CAST(ROUND(UNIX_TIMESTAMP(foto.actualizada_en) * 1000) AS UNSIGNED) AS foto_version';
const fotoVersion = (fila) => (fila?.foto_version === null || fila?.foto_version === undefined
  ? null
  : Number(fila.foto_version));

// El tipo se deduce de los primeros bytes del archivo, no del encabezado que manda el cliente.
const detectarTipo = (buffer) => {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  return null;
};

/**
 * PUT /api/auth/me/foto
 * Sube o reemplaza la foto de perfil propia. El cuerpo es la imagen (JPEG, PNG o WebP).
 */
const subirFoto = async (req, res) => {
  const contenido = Buffer.isBuffer(req.body) ? req.body : null;

  if (!contenido || contenido.length === 0) {
    return res.status(400).json({ mensaje: 'Enviá la foto como imagen JPEG, PNG o WebP' });
  }

  if (contenido.length > TAMANO_MAXIMO) {
    return res.status(413).json({ mensaje: 'La foto es demasiado pesada' });
  }

  const tipo = detectarTipo(contenido);
  if (!tipo) {
    return res.status(400).json({ mensaje: 'El archivo no es una imagen JPEG, PNG o WebP' });
  }

  try {
    await pool.execute(
      `INSERT INTO fotos_perfil (usuario_id, contenido, tipo)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE contenido = VALUES(contenido), tipo = VALUES(tipo), actualizada_en = CURRENT_TIMESTAMP(3)`,
      [req.auth.userId, contenido, tipo]
    );

    const [filas] = await pool.execute(
      `SELECT ${FOTO_VERSION_SQL} FROM fotos_perfil AS foto WHERE foto.usuario_id = ?`,
      [req.auth.userId]
    );

    return res.json({ mensaje: 'Foto actualizada', foto_version: fotoVersion(filas[0]) });
  } catch (error) {
    console.error('Error en PUT /api/auth/me/foto:', error);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

/**
 * DELETE /api/auth/me/foto
 * Quita la foto de perfil propia; vuelven a verse las iniciales.
 */
const borrarFoto = async (req, res) => {
  try {
    await pool.execute('DELETE FROM fotos_perfil WHERE usuario_id = ?', [req.auth.userId]);
    return res.json({ mensaje: 'Foto eliminada', foto_version: null });
  } catch (error) {
    console.error('Error en DELETE /api/auth/me/foto:', error);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

/**
 * GET /api/usuarios/:id/foto
 * Devuelve la foto de un integrante. Muchos son menores, así que solo la ven:
 * la persona misma, dirección, secretaría y los consejeros de su clase o de su unidad.
 */
const verFoto = async (req, res) => {
  const usuarioId = /^\d+$/.test(req.params.id) ? Number(req.params.id) : NaN;
  if (!Number.isSafeInteger(usuarioId) || usuarioId <= 0) {
    return res.status(400).json({ mensaje: 'El identificador del usuario no es válido' });
  }

  try {
    const [filas] = await pool.execute(
      `SELECT f.contenido, f.tipo, u.unidad_id, u.clase_actual_id, u.estado,
         mira.unidad_id AS unidad_del_que_mira, mira.clase_actual_id AS clase_del_que_mira
       FROM fotos_perfil AS f
       JOIN usuarios AS u ON u.id = f.usuario_id
       LEFT JOIN usuarios AS mira ON mira.id = ?
       WHERE f.usuario_id = ?`,
      [req.auth.userId, usuarioId]
    );

    const foto = filas[0];
    const esPropia = usuarioId === req.auth.userId;
    const esAdministracion = req.auth.rol === 'DIRECTOR' || req.auth.esSecretario === true;
    // El consejero guía una clase y pertenece a una unidad: ve a los chicos de las dos.
    const mismaClase = foto?.clase_actual_id != null && foto.clase_actual_id === foto.clase_del_que_mira;
    const mismaUnidad = foto?.unidad_id != null && foto.unidad_id === foto.unidad_del_que_mira;
    const esSuConsejero = req.auth.rol === 'CONSEJERO'
      && foto?.estado === 'ACTIVO'
      && (mismaClase || mismaUnidad);

    // Sin permiso se responde igual que sin foto, para no revelar quién tiene una.
    if (!foto || !(esPropia || esAdministracion || esSuConsejero)) {
      return res.status(404).json({ mensaje: 'Foto no encontrada' });
    }

    res.set({
      'Content-Type': foto.tipo,
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff'
    });
    return res.send(foto.contenido);
  } catch (error) {
    console.error('Error en GET /api/usuarios/:id/foto:', error);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

module.exports = { subirFoto, borrarFoto, verFoto, TAMANO_MAXIMO, FOTO_VERSION_SQL, fotoVersion };
