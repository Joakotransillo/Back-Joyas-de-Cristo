const pool = require('../config/db');
const { construirCuadernillo } = require('./cuadernilloController');
const { FOTO_VERSION_SQL, fotoVersion } = require('./fotoPerfilController');

const ASISTENCIAS_EN_FICHA = 10;

const idValido = (valor) => {
  const numero = Number(valor);
  return Number.isSafeInteger(numero) && numero > 0 ? numero : null;
};

/** Devuelve el conquistador si es activo y de la clase que guía el consejero autenticado. */
const conquistadorDeMiClase = async (consejeroId, conquistadorId, conexion = pool) => {
  const [filas] = await conexion.execute(
    `SELECT conquistador.id, conquistador.nombre_completo, conquistador.fecha_nacimiento,
            unidad.id AS unidad_id, unidad.nombre AS unidad_nombre,
            ${FOTO_VERSION_SQL}
     FROM usuarios AS consejero
     JOIN usuarios AS conquistador
       ON conquistador.clase_actual_id = consejero.clase_actual_id
      AND conquistador.rol = 'CONQUISTADOR'
      AND conquistador.estado = 'ACTIVO'
     LEFT JOIN unidades AS unidad
       ON unidad.id = conquistador.unidad_id
     LEFT JOIN fotos_perfil AS foto
       ON foto.usuario_id = conquistador.id
     WHERE consejero.id = ?
       AND consejero.rol = 'CONSEJERO'
       AND consejero.estado = 'ACTIVO'
       AND consejero.clase_actual_id IS NOT NULL
       AND conquistador.id = ?
     LIMIT 1`,
    [consejeroId, conquistadorId]
  );
  return filas[0] || null;
};

const edadEnAnios = (fechaNacimiento, hoy = new Date()) => {
  if (!fechaNacimiento) return null;
  const [anio, mes, dia] = String(fechaNacimiento).slice(0, 10).split('-').map(Number);
  if (!anio || !mes || !dia) return null;
  let edad = hoy.getUTCFullYear() - anio;
  const antesDelCumple = hoy.getUTCMonth() + 1 < mes || (hoy.getUTCMonth() + 1 === mes && hoy.getUTCDate() < dia);
  if (antesDelCumple) edad -= 1;
  return edad >= 0 && edad < 120 ? edad : null;
};

/**
 * GET /api/consejero/conquistadores/:id/cuadernillo
 * El consejero ve el cuadernillo de un conquistador de su clase para saber qué firmar.
 */
const obtenerCuadernilloDeConquistador = async (req, res) => {
  const conquistadorId = Number(req.params.id);
  if (!Number.isSafeInteger(conquistadorId) || conquistadorId < 1) {
    return res.status(400).json({ mensaje: 'El identificador del conquistador no es válido' });
  }

  try {
    const [filas] = await pool.execute(
      `SELECT conquistador.id, conquistador.nombre_completo
       FROM usuarios AS consejero
       JOIN usuarios AS conquistador
         ON conquistador.clase_actual_id = consejero.clase_actual_id
        AND conquistador.rol = 'CONQUISTADOR'
        AND conquistador.estado = 'ACTIVO'
       WHERE consejero.id = ?
         AND consejero.rol = 'CONSEJERO'
         AND consejero.estado = 'ACTIVO'
         AND consejero.clase_actual_id IS NOT NULL
         AND conquistador.id = ?
       LIMIT 1`,
      [req.auth.userId, conquistadorId]
    );

    if (filas.length === 0) {
      return res.status(404).json({ mensaje: 'Ese conquistador no es de tu clase o no está activo' });
    }

    const { status, cuerpo } = await construirCuadernillo(conquistadorId);
    if (status !== 200) {
      return res.status(status).json(cuerpo);
    }

    return res.json({
      conquistador: { id: filas[0].id, nombre_completo: filas[0].nombre_completo },
      ...cuerpo
    });
  } catch (error) {
    console.error('Error en GET /api/consejero/conquistadores/:id/cuadernillo:', error);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

/**
 * GET /api/consejero/conquistadores/:id/ficha
 * Todo lo que el consejero necesita para seguir a un chico de su clase:
 * datos básicos, cuadernillo con quién firmó cada requisito, especialidades y últimas asistencias.
 */
const obtenerFichaDeConquistador = async (req, res) => {
  const conquistadorId = idValido(req.params.id);
  if (!conquistadorId) {
    return res.status(400).json({ mensaje: 'El identificador del conquistador no es válido' });
  }

  try {
    const conquistador = await conquistadorDeMiClase(req.auth.userId, conquistadorId);
    if (!conquistador) {
      return res.status(404).json({ mensaje: 'Ese conquistador no es de tu clase o no está activo' });
    }

    const [{ status, cuerpo }, [firmas], [especialidades], [asistencias]] = await Promise.all([
      construirCuadernillo(conquistadorId),
      pool.execute(
        `SELECT progreso.requisito_id, evaluador.nombre_completo AS evaluador_nombre
         FROM progreso_cuadernillo AS progreso
         LEFT JOIN usuarios AS evaluador ON evaluador.id = progreso.evaluador_id
         WHERE progreso.usuario_id = ?`,
        [conquistadorId]
      ),
      pool.execute(
        `SELECT especialidad.id, especialidad.nombre, especialidad.codigo, categoria.nombre AS categoria,
                categoria.sigla AS categoria_sigla, categoria.color AS categoria_color,
                eu.fecha_completado, evaluador.nombre_completo AS evaluador_nombre
         FROM especialidades_usuario AS eu
         JOIN especialidades AS especialidad ON especialidad.id = eu.especialidad_id
         JOIN categorias_especialidad AS categoria ON categoria.id = especialidad.categoria_id
         LEFT JOIN usuarios AS evaluador ON evaluador.id = eu.evaluador_id
         WHERE eu.usuario_id = ?
         ORDER BY eu.fecha_completado DESC, especialidad.nombre`,
        [conquistadorId]
      ),
      pool.execute(
        `SELECT fecha, presente, puntualidad, biblia, uniforme, cuota
         FROM asistencia
         WHERE usuario_id = ?
         ORDER BY fecha DESC
         LIMIT ${ASISTENCIAS_EN_FICHA}`,
        [conquistadorId]
      )
    ]);

    const evaluadorPorRequisito = new Map(firmas.map((firma) => [firma.requisito_id, firma.evaluador_nombre]));

    let cuadernillo = null;
    let clase = null;
    let motivoSinCuadernillo = null;
    let total = 0;
    let firmados = 0;

    if (status === 200) {
      clase = cuerpo.clase;
      cuadernillo = cuerpo.cuadernillos.map((libro) => ({
        ...libro,
        categorias: libro.categorias.map((categoria) => ({
          ...categoria,
          requisitos: categoria.requisitos.map((requisito) => {
            total += 1;
            if (requisito.firmado) firmados += 1;
            return {
              id: requisito.id,
              numero_item: requisito.numero_item,
              descripcion: requisito.descripcion,
              firmado: requisito.firmado,
              fecha_firma: requisito.fecha_firma,
              evaluador_nombre: requisito.firmado ? evaluadorPorRequisito.get(requisito.id) || null : null
            };
          })
        }))
      }));
    } else {
      motivoSinCuadernillo = cuerpo.mensaje;
      if (status === 404 && cuerpo.mensaje !== 'No se encontró el usuario') {
        const [filasClase] = await pool.execute(
          `SELECT clase.id, clase.nombre, clase.color_insignia
           FROM usuarios AS u JOIN clases AS clase ON clase.id = u.clase_actual_id
           WHERE u.id = ?`,
          [conquistadorId]
        );
        clase = filasClase[0] || null;
      }
    }

    const asistenciaOrdenada = asistencias.reverse().map((fila) => ({
      fecha: fila.fecha,
      presente: Boolean(fila.presente),
      puntualidad: Boolean(fila.puntualidad),
      biblia: Boolean(fila.biblia),
      uniforme: Boolean(fila.uniforme),
      cuota: Boolean(fila.cuota)
    }));

    return res.json({
      conquistador: {
        id: conquistador.id,
        nombre_completo: conquistador.nombre_completo,
        edad: edadEnAnios(conquistador.fecha_nacimiento),
        foto_version: fotoVersion(conquistador),
        unidad: conquistador.unidad_id === null ? null : { id: conquistador.unidad_id, nombre: conquistador.unidad_nombre },
        clase
      },
      avance: {
        total_requisitos: total,
        requisitos_firmados: firmados,
        porcentaje: total ? Math.round((firmados / total) * 100) : 0
      },
      cuadernillo,
      motivo_sin_cuadernillo: motivoSinCuadernillo,
      especialidades,
      asistencia: asistenciaOrdenada
    });
  } catch (error) {
    console.error('Error en GET /api/consejero/conquistadores/:id/ficha:', error);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

/**
 * DELETE /api/consejero/conquistadores/:id/requisitos/:requisitoId
 * Quita una firma puesta por error. Solo sobre chicos de la clase del consejero.
 */
const quitarFirma = async (req, res) => {
  const conquistadorId = idValido(req.params.id);
  const requisitoId = idValido(req.params.requisitoId);
  if (!conquistadorId || !requisitoId) {
    return res.status(400).json({ mensaje: 'Los identificadores no son válidos' });
  }

  try {
    const conquistador = await conquistadorDeMiClase(req.auth.userId, conquistadorId);
    if (!conquistador) {
      return res.status(404).json({ mensaje: 'Ese conquistador no es de tu clase o no está activo' });
    }

    const [resultado] = await pool.execute(
      'DELETE FROM progreso_cuadernillo WHERE usuario_id = ? AND requisito_id = ?',
      [conquistadorId, requisitoId]
    );

    if (resultado.affectedRows === 0) {
      return res.status(404).json({ mensaje: 'Ese requisito no estaba firmado' });
    }

    return res.json({ mensaje: 'Firma quitada', requisito_id: requisitoId });
  } catch (error) {
    console.error('Error en DELETE /api/consejero/conquistadores/:id/requisitos/:requisitoId:', error);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

module.exports = { obtenerCuadernilloDeConquistador, obtenerFichaDeConquistador, quitarFirma, edadEnAnios };
