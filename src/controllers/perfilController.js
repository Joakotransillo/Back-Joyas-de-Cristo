const pool = require('../config/db');
const { FOTO_VERSION_SQL, fotoVersion } = require('./fotoPerfilController');

// Perfil de una persona del club: sus datos, las clases que completó (la investidura) y sus especialidades.
// Cada uno ve el suyo; la dirección, el de cualquiera; un consejero, el de los chicos de su clase.
// Las clases completadas las marca la dirección.

const idValido = (valor) => (/^\d+$/.test(String(valor)) ? Number(valor) : NaN);
const ANIO_MINIMO = 1950;

async function personaVisible(auth, usuarioId) {
  const [filas] = await pool.execute(
    `SELECT u.id, u.nombre_completo, u.rol, u.es_secretario, u.es_tesorero, u.estado,
       u.unidad_id, un.nombre AS unidad_nombre,
       u.clase_actual_id, c.nombre AS clase_nombre, c.color_insignia,
       mira.clase_actual_id AS clase_del_que_mira,
       ${FOTO_VERSION_SQL}
     FROM usuarios AS u
     LEFT JOIN unidades AS un ON un.id = u.unidad_id
     LEFT JOIN clases AS c ON c.id = u.clase_actual_id
     LEFT JOIN fotos_perfil AS foto ON foto.usuario_id = u.id
     LEFT JOIN usuarios AS mira ON mira.id = ? AND mira.estado = 'ACTIVO'
     WHERE u.id = ?`,
    [auth.userId, usuarioId]
  );
  const persona = filas[0];
  if (!persona) return null;

  const esPropio = persona.id === auth.userId;
  const esDireccion = auth.rol === 'DIRECTOR';
  const esSuConsejero = auth.rol === 'CONSEJERO'
    && persona.rol === 'CONQUISTADOR'
    && persona.estado === 'ACTIVO'
    && persona.clase_actual_id !== null
    && persona.clase_actual_id === persona.clase_del_que_mira;
  return esPropio || esDireccion || esSuConsejero ? persona : null;
}

/**
 * GET /api/perfiles/:id
 * Datos, clases (todas, con el año si la completó) y especialidades de una persona.
 */
const obtenerPerfilDe = async (req, res) => {
  const usuarioId = idValido(req.params.id);
  if (!Number.isSafeInteger(usuarioId) || usuarioId <= 0) {
    return res.status(400).json({ mensaje: 'El identificador del usuario no es válido' });
  }

  try {
    const persona = await personaVisible(req.auth, usuarioId);
    // Sin permiso se responde igual que si no existiera.
    if (!persona) return res.status(404).json({ mensaje: 'No encontramos ese perfil' });

    const [clases] = await pool.execute(
      `SELECT c.id, c.nombre, c.color_insignia, cc.anio
       FROM clases AS c
       LEFT JOIN clases_completadas AS cc ON cc.clase_id = c.id AND cc.usuario_id = ?
       ORDER BY c.id`,
      [usuarioId]
    );
    const [especialidades] = await pool.execute(
      `SELECT e.id, e.nombre, e.codigo, e.insignia_url, c.nombre AS categoria, c.sigla AS categoria_sigla,
              c.color AS categoria_color, eu.fecha_completado
       FROM especialidades_usuario eu
       JOIN especialidades e ON e.id = eu.especialidad_id
       JOIN categorias_especialidad c ON c.id = e.categoria_id
       WHERE eu.usuario_id = ?
       ORDER BY eu.fecha_completado DESC, e.nombre`,
      [usuarioId]
    );

    return res.json({
      usuario: {
        id: persona.id,
        nombre_completo: persona.nombre_completo,
        rol: persona.rol,
        es_secretario: persona.rol === 'CONSEJERO' && Number(persona.es_secretario) === 1,
        es_tesorero: persona.rol === 'CONSEJERO' && Number(persona.es_tesorero) === 1,
        activo: persona.estado === 'ACTIVO',
        unidad: persona.unidad_id === null ? null : { id: persona.unidad_id, nombre: persona.unidad_nombre },
        clase: persona.clase_actual_id === null
          ? null
          : { id: persona.clase_actual_id, nombre: persona.clase_nombre, color_insignia: persona.color_insignia },
        foto_version: fotoVersion(persona)
      },
      es_propio: persona.id === req.auth.userId,
      puede_marcar_clases: req.auth.rol === 'DIRECTOR',
      clases: clases.map((clase) => ({
        id: clase.id,
        nombre: clase.nombre,
        color_insignia: clase.color_insignia,
        completada: clase.anio !== null,
        anio: clase.anio === null ? null : Number(clase.anio)
      })),
      especialidades
    });
  } catch (error) {
    console.error('Error en GET /api/perfiles/:id:', error);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

async function validarPersonaYClase(req, res) {
  const usuarioId = idValido(req.params.id);
  const claseId = idValido(req.params.claseId);
  if (!Number.isSafeInteger(usuarioId) || usuarioId <= 0 || !Number.isSafeInteger(claseId) || claseId <= 0) {
    res.status(400).json({ mensaje: 'El usuario o la clase no son válidos' });
    return null;
  }
  const [[persona]] = await pool.execute('SELECT id FROM usuarios WHERE id = ?', [usuarioId]);
  if (!persona) {
    res.status(404).json({ mensaje: 'No encontramos a esa persona' });
    return null;
  }
  const [[clase]] = await pool.execute('SELECT id FROM clases WHERE id = ?', [claseId]);
  if (!clase) {
    res.status(404).json({ mensaje: 'No encontramos esa clase' });
    return null;
  }
  return { usuarioId, claseId };
}

/**
 * PUT /api/perfiles/:id/clases/:claseId   Body: { anio }
 * La dirección marca que esa persona completó la clase en ese año (o le corrige el año).
 */
const marcarClaseCompletada = async (req, res) => {
  const anio = req.body?.anio;
  const actual = new Date().getFullYear();
  if (!Number.isInteger(anio) || anio < ANIO_MINIMO || anio > actual) {
    return res.status(400).json({ mensaje: `Indicá un año entre ${ANIO_MINIMO} y ${actual}` });
  }

  try {
    const ids = await validarPersonaYClase(req, res);
    if (!ids) return undefined;
    await pool.execute(
      `INSERT INTO clases_completadas (usuario_id, clase_id, anio, registrado_por)
       VALUES (?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE anio = VALUES(anio), registrado_por = VALUES(registrado_por)`,
      [ids.usuarioId, ids.claseId, anio, req.auth.userId]
    );
    return res.json({ mensaje: 'Clase marcada como completada', clase_id: ids.claseId, anio });
  } catch (error) {
    console.error('Error en PUT /api/perfiles/:id/clases/:claseId:', error);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

/**
 * DELETE /api/perfiles/:id/clases/:claseId
 * La dirección saca una clase completada (por si se marcó por error).
 */
const quitarClaseCompletada = async (req, res) => {
  try {
    const ids = await validarPersonaYClase(req, res);
    if (!ids) return undefined;
    await pool.execute('DELETE FROM clases_completadas WHERE usuario_id = ? AND clase_id = ?', [ids.usuarioId, ids.claseId]);
    return res.json({ mensaje: 'Clase quitada', clase_id: ids.claseId });
  } catch (error) {
    console.error('Error en DELETE /api/perfiles/:id/clases/:claseId:', error);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

module.exports = { obtenerPerfilDe, marcarClaseCompletada, quitarClaseCompletada };
