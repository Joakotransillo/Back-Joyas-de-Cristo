const pool = require('../config/db');
const { hashPassword, generarContrasenaTemporal } = require('../utils/passwordHelper');
const { claseDelConsejero } = require('./claseDelConsejero');

// Restablecer la contraseña de alguien que se la olvidó: se genera una temporal, se cierran
// sus sesiones abiertas y la temporal se devuelve una sola vez a quien la pidió, para que
// se la pase en persona. Después la persona la cambia en Configuración.

const crearError = (status, mensaje) => Object.assign(new Error(mensaje), { status });

const parsearId = (valor) => {
  const id = Number(valor);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};

/** Pone la temporal y cierra las sesiones. Devuelve la contraseña en texto plano. */
const ponerContrasenaTemporal = async (conexion, usuarioId) => {
  const temporal = generarContrasenaTemporal();
  await conexion.execute('UPDATE usuarios SET password_hash = ? WHERE id = ?', [await hashPassword(temporal), usuarioId]);
  await conexion.execute(
    'UPDATE sesiones SET revocada_en = UTC_TIMESTAMP(3) WHERE usuario_id = ? AND revocada_en IS NULL',
    [usuarioId]
  );
  return temporal;
};

const responder = (res, usuario, temporal) => {
  // La contraseña no tiene que quedar guardada en ningún caché.
  res.set('Cache-Control', 'no-store');
  return res.json({
    mensaje: 'Contraseña restablecida',
    usuario: { id: usuario.id, nombre_completo: usuario.nombre_completo, email: usuario.email },
    contrasena_temporal: temporal
  });
};

const responderError = (res, error, ruta) => {
  if (error.status) return res.status(error.status).json({ mensaje: error.message });
  console.error(`Error en ${ruta}:`, error);
  return res.status(500).json({ mensaje: 'Error interno del servidor' });
};

/**
 * POST /api/director/usuarios/:id/restablecer-contrasena
 * La dirección restablece la contraseña de cualquier integrante, menos la propia
 * (esa se cambia en Configuración, con la contraseña actual).
 */
const restablecerPorDireccion = async (req, res) => {
  const id = parsearId(req.params.id);
  if (!id) return res.status(400).json({ mensaje: 'El identificador del usuario no es válido' });
  if (id === req.auth.userId) {
    return res.status(409).json({ mensaje: 'Tu propia contraseña la cambiás en Configuración' });
  }

  const conexion = await pool.getConnection();
  try {
    await conexion.beginTransaction();
    const [filas] = await conexion.execute(
      'SELECT id, nombre_completo, email FROM usuarios WHERE id = ? FOR UPDATE',
      [id]
    );
    if (filas.length === 0) throw crearError(404, 'No encontramos a ese integrante');
    const temporal = await ponerContrasenaTemporal(conexion, id);
    await conexion.commit();
    return responder(res, filas[0], temporal);
  } catch (error) {
    await conexion.rollback();
    return responderError(res, error, 'POST /api/director/usuarios/:id/restablecer-contrasena');
  } finally {
    conexion.release();
  }
};

/**
 * POST /api/consejero/conquistadores/:id/restablecer-contrasena
 * El consejero restablece la contraseña de un conquistador activo de la clase que guía.
 */
const restablecerPorConsejero = async (req, res) => {
  const id = parsearId(req.params.id);
  if (!id) return res.status(400).json({ mensaje: 'El identificador del conquistador no es válido' });

  const conexion = await pool.getConnection();
  try {
    await conexion.beginTransaction();
    const clase = await claseDelConsejero(conexion, req.auth.userId);
    const [filas] = await conexion.execute(
      `SELECT id, nombre_completo, email
       FROM usuarios
       WHERE id = ? AND rol = 'CONQUISTADOR' AND estado = 'ACTIVO' AND clase_actual_id = ?
       FOR UPDATE`,
      [id, clase.id]
    );
    if (filas.length === 0) throw crearError(404, 'Ese conquistador no es de tu clase');
    const temporal = await ponerContrasenaTemporal(conexion, id);
    await conexion.commit();
    return responder(res, filas[0], temporal);
  } catch (error) {
    await conexion.rollback();
    return responderError(res, error, 'POST /api/consejero/conquistadores/:id/restablecer-contrasena');
  } finally {
    conexion.release();
  }
};

module.exports = { restablecerPorDireccion, restablecerPorConsejero };
