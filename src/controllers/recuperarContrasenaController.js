// Recuperar la contraseña por mail: se pide un enlace de un solo uso (vence en 1 hora) y con él
// se elige una contraseña nueva. Respuestas iguales exista o no la cuenta, para no revelar correos.
const crypto = require('crypto');
const pool = require('../config/db');
const { hashPassword } = require('../utils/passwordHelper');
const { enviarCorreo, escaparHtml } = require('../utils/correo');

const MINUTOS_VIGENCIA = 60;
const PEDIDOS_POR_HORA_POR_CUENTA = 3;
const PEDIDOS_POR_IP = 5;
const VENTANA_IP_MS = 15 * 60 * 1000;
const MENSAJE_ENVIADO = 'Si el correo está registrado, te llega un mail con un enlace para elegir una contraseña nueva. '
  + 'Revisá también la carpeta de spam.';

// Límite por IP en memoria: alcanza para un solo servidor y evita que se use para mandar mails en cadena.
const pedidosPorIp = new Map();
const superaLimiteIp = (ip) => {
  const ahora = Date.now();
  const recientes = (pedidosPorIp.get(ip) || []).filter((momento) => ahora - momento < VENTANA_IP_MS);
  recientes.push(ahora);
  pedidosPorIp.set(ip, recientes);
  if (pedidosPorIp.size > 5000) {
    for (const [clave, momentos] of pedidosPorIp) {
      if (momentos.every((momento) => ahora - momento >= VENTANA_IP_MS)) pedidosPorIp.delete(clave);
    }
  }
  return recientes.length > PEDIDOS_POR_IP;
};

const hashDelToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

/** Dirección del front para armar el enlace: FRONT_URL, o la primera de CORS_ORIGINS. */
const direccionDelFront = () => {
  const configurada = process.env.FRONT_URL || (process.env.CORS_ORIGINS || '').split(',')[0];
  return (configurada || 'http://localhost:5173').trim().replace(/\/+$/, '');
};

const mandarEnlace = async (email) => {
  const [usuarios] = await pool.execute(
    "SELECT id, nombre_completo, email FROM usuarios WHERE LOWER(email) = ? AND estado = 'ACTIVO' LIMIT 1",
    [email]
  );
  if (usuarios.length === 0) return;
  const usuario = usuarios[0];

  // Limpieza: los enlaces viejos ya no sirven.
  await pool.execute('DELETE FROM recuperaciones_contrasena WHERE expira_en < DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 DAY)');

  // Se bloquea la cuenta mientras se cuenta, para que varios pedidos juntos no pasen el límite.
  // (Las fechas de esta tabla van en UTC, igual que las de las sesiones.)
  const token = crypto.randomBytes(32).toString('base64url');
  const conexion = await pool.getConnection();
  try {
    await conexion.beginTransaction();
    await conexion.execute('SELECT id FROM usuarios WHERE id = ? FOR UPDATE', [usuario.id]);
    const [[{ recientes }]] = await conexion.execute(
      'SELECT COUNT(*) AS recientes FROM recuperaciones_contrasena WHERE usuario_id = ? AND creado_en > DATE_SUB(UTC_TIMESTAMP(3), INTERVAL 1 HOUR)',
      [usuario.id]
    );
    if (Number(recientes) >= PEDIDOS_POR_HORA_POR_CUENTA) {
      await conexion.rollback();
      return;
    }
    await conexion.execute(
      `INSERT INTO recuperaciones_contrasena (usuario_id, token_hash, expira_en, creado_en)
       VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(3), INTERVAL ${MINUTOS_VIGENCIA} MINUTE), UTC_TIMESTAMP(3))`,
      [usuario.id, hashDelToken(token)]
    );
    await conexion.commit();
  } catch (error) {
    await conexion.rollback().catch(() => {});
    throw error;
  } finally {
    conexion.release();
  }

  const enlace = `${direccionDelFront()}/restablecer-contrasena?token=${token}`;
  const nombre = usuario.nombre_completo.trim().split(/\s+/)[0];
  await enviarCorreo({
    para: usuario.email,
    asunto: 'Elegí una contraseña nueva - Joyas de Cristo',
    texto: [
      `Hola ${nombre}:`,
      '',
      'Pediste elegir una contraseña nueva para entrar a la app del Club Joyas de Cristo.',
      `Abrí este enlace (vence en ${MINUTOS_VIGENCIA} minutos y sirve una sola vez):`,
      enlace,
      '',
      'Si no lo pediste vos, ignorá este mail: tu contraseña no cambia.'
    ].join('\n'),
    html: `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#1f2a24;max-width:520px">
  <p>Hola ${escaparHtml(nombre)}:</p>
  <p>Pediste elegir una contraseña nueva para entrar a la app del <b>Club Joyas de Cristo</b>.</p>
  <p><a href="${escaparHtml(enlace)}" style="display:inline-block;padding:12px 20px;border-radius:999px;background:#1f5b3a;color:#fff;text-decoration:none;font-weight:bold">Elegir contraseña nueva</a></p>
  <p style="font-size:14px;color:#5e6963">El enlace vence en ${MINUTOS_VIGENCIA} minutos y sirve una sola vez.
  Si no lo pediste vos, ignorá este mail: tu contraseña no cambia.</p>
</div>`
  });
};

/**
 * POST /api/auth/olvide-contrasena  Body: { email }
 * Siempre responde lo mismo (exista o no la cuenta) y manda el mail después de responder,
 * así ni el mensaje ni la demora revelan qué correos están registrados.
 */
const olvideContrasena = async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  if (!email || email.length > 150 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ mensaje: 'Ingresá un correo válido' });
  }
  if (superaLimiteIp(req.ip || 'sin-ip')) {
    return res.status(429).json({ mensaje: 'Hiciste muchos pedidos seguidos. Esperá unos minutos y probá de nuevo.' });
  }
  res.json({ mensaje: MENSAJE_ENVIADO });
  mandarEnlace(email).catch((error) => console.error('Error al mandar el enlace de recuperación:', error.message));
  return undefined;
};

/**
 * POST /api/auth/restablecer-contrasena  Body: { token, password }
 * Cambia la contraseña con un enlace vigente y sin usar, lo marca usado (y los demás de esa
 * cuenta) y cierra todas sus sesiones.
 */
const restablecerContrasena = async (req, res) => {
  const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
  const password = req.body?.password;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    return res.status(400).json({ mensaje: 'El enlace no es válido. Pedí uno nuevo.' });
  }
  if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password, 'utf8') > 72) {
    return res.status(400).json({ mensaje: 'La contraseña debe tener al menos 8 caracteres y hasta 72 bytes' });
  }

  let conexion;
  let transaccion = false;
  try {
    conexion = await pool.getConnection();
    await conexion.beginTransaction();
    transaccion = true;
    const [filas] = await conexion.execute(
      `SELECT r.id, r.usuario_id
       FROM recuperaciones_contrasena AS r
       JOIN usuarios AS u ON u.id = r.usuario_id
       WHERE r.token_hash = ? AND r.usado_en IS NULL AND r.expira_en > UTC_TIMESTAMP(3) AND u.estado = 'ACTIVO'
       FOR UPDATE`,
      [hashDelToken(token)]
    );
    if (filas.length === 0) {
      await conexion.rollback();
      transaccion = false;
      return res.status(400).json({ mensaje: 'El enlace venció o ya se usó. Pedí uno nuevo.' });
    }
    const usuarioId = filas[0].usuario_id;
    await conexion.execute('UPDATE usuarios SET password_hash = ? WHERE id = ?', [await hashPassword(password), usuarioId]);
    await conexion.execute(
      'UPDATE recuperaciones_contrasena SET usado_en = UTC_TIMESTAMP(3) WHERE usuario_id = ? AND usado_en IS NULL',
      [usuarioId]
    );
    await conexion.execute(
      'UPDATE sesiones SET revocada_en = UTC_TIMESTAMP(3) WHERE usuario_id = ? AND revocada_en IS NULL',
      [usuarioId]
    );
    await conexion.commit();
    transaccion = false;
    return res.json({ mensaje: 'Listo, ya podés entrar con tu contraseña nueva.' });
  } catch (error) {
    if (conexion && transaccion) await conexion.rollback().catch(() => {});
    console.error('Error en POST /api/auth/restablecer-contrasena:', error);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  } finally {
    if (conexion) conexion.release();
  }
};

module.exports = { olvideContrasena, restablecerContrasena };
