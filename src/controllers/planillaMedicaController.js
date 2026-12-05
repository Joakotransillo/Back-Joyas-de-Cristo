const pool = require('../config/db');
const { FOTO_VERSION_SQL, fotoVersion } = require('./fotoPerfilController');

// La planilla médica es la fotocopia escaneada (PDF o fotos), cargada por página.
// Son datos de salud de menores: estas rutas son solo para la dirección.

// El front achica las fotos antes de subirlas (quedan en unos cientos de KB). Un PDF escaneado
// puede pesar más; el tope deja margen sin dejar que la base se llene.
const TAMANO_MAXIMO = 5 * 1024 * 1024;
const PAGINAS_MAXIMAS = 8;
// Una planilla con más de un año se marca como vencida.
const DIAS_VIGENCIA = 365;

const crearError = (status, mensaje) => Object.assign(new Error(mensaje), { status });

// El tipo se deduce de los primeros bytes del archivo, no del encabezado que manda el cliente.
const detectarTipo = (buffer) => {
  if (buffer.length >= 5 && buffer.toString('ascii', 0, 5) === '%PDF-') return 'application/pdf';
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  return null;
};

const parsearId = (valor) => {
  const id = Number(valor);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};

// Fecha YYYY-MM-DD real, no futura.
const parsearFecha = (valor) => {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return null;
  const fecha = new Date(valor + 'T12:00:00Z');
  if (Number.isNaN(fecha.getTime()) || fecha.toISOString().slice(0, 10) !== valor) return null;
  if (fecha.getTime() > Date.now() + 24 * 60 * 60 * 1000) return null;
  return valor;
};

const aTexto = (fecha) => {
  if (!fecha) return null;
  if (typeof fecha === 'string') return fecha.slice(0, 10);
  const y = fecha.getFullYear();
  const m = String(fecha.getMonth() + 1).padStart(2, '0');
  const d = String(fecha.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

const estaVencida = (fecha) => {
  const texto = aTexto(fecha);
  if (!texto) return false;
  const dias = (Date.now() - new Date(texto + 'T12:00:00Z').getTime()) / (24 * 60 * 60 * 1000);
  return dias > DIAS_VIGENCIA;
};

const conquistadorPublico = (fila) => ({
  id: fila.id,
  nombre_completo: fila.nombre_completo,
  estado: fila.estado,
  foto_version: fotoVersion(fila),
  unidad: fila.unidad_id === null ? null : { id: fila.unidad_id, nombre: fila.unidad_nombre },
  clase: fila.clase_id === null ? null : { id: fila.clase_id, nombre: fila.clase_nombre, color_insignia: fila.color_insignia }
});

const CONSULTA_CONQUISTADORES = `
  SELECT u.id, u.nombre_completo, u.estado,
    un.id AS unidad_id, un.nombre AS unidad_nombre,
    cl.id AS clase_id, cl.nombre AS clase_nombre, cl.color_insignia,
    ${FOTO_VERSION_SQL},
    pm.fecha AS planilla_fecha, pm.actualizada_en AS planilla_actualizada_en,
    (SELECT COUNT(*) FROM planillas_medicas_paginas AS pp WHERE pp.usuario_id = u.id) AS planilla_paginas
  FROM usuarios AS u
  LEFT JOIN fotos_perfil AS foto ON foto.usuario_id = u.id
  LEFT JOIN unidades AS un ON un.id = u.unidad_id
  LEFT JOIN clases AS cl ON cl.id = u.clase_actual_id
  LEFT JOIN planillas_medicas AS pm ON pm.usuario_id = u.id
  WHERE u.rol = 'CONQUISTADOR'`;

// Resumen de la planilla para listados. Sin páginas cuenta como que no tiene.
const resumenPlanilla = (fila) => {
  const paginas = Number(fila.planilla_paginas || 0);
  if (!fila.planilla_fecha || paginas === 0) return null;
  return {
    fecha: aTexto(fila.planilla_fecha),
    vencida: estaVencida(fila.planilla_fecha),
    paginas,
    actualizada_en: fila.planilla_actualizada_en
  };
};

const buscarConquistador = async (conexion, id) => {
  const [filas] = await conexion.execute(`${CONSULTA_CONQUISTADORES} AND u.id = ?`, [id]);
  if (filas.length === 0) throw crearError(404, 'No encontramos a ese conquistador');
  return filas[0];
};

const detallePlanilla = async (conexion, id) => {
  const [planillas] = await conexion.execute(
    `SELECT pm.fecha, pm.actualizada_en, quien.nombre_completo AS subida_por
     FROM planillas_medicas AS pm
     LEFT JOIN usuarios AS quien ON quien.id = pm.subida_por
     WHERE pm.usuario_id = ?`,
    [id]
  );
  if (planillas.length === 0) return null;
  const [paginas] = await conexion.execute(
    `SELECT id, tipo, tamano, creada_en
     FROM planillas_medicas_paginas
     WHERE usuario_id = ?
     ORDER BY id`,
    [id]
  );
  const planilla = planillas[0];
  return {
    fecha: aTexto(planilla.fecha),
    vencida: estaVencida(planilla.fecha),
    actualizada_en: planilla.actualizada_en,
    subida_por: planilla.subida_por,
    paginas: paginas.map((pagina, indice) => ({
      id: pagina.id,
      numero: indice + 1,
      tipo: pagina.tipo,
      tamano: pagina.tamano,
      creada_en: pagina.creada_en
    }))
  };
};

const responderError = (res, error, ruta) => {
  if (error.status) return res.status(error.status).json({ mensaje: error.message });
  console.error(`Error en ${ruta}:`, error);
  return res.status(500).json({ mensaje: 'Error interno del servidor' });
};

/**
 * GET /api/director/planillas-medicas
 * Los conquistadores activos con el estado de su planilla médica (al día, vencida o sin cargar).
 */
const listarPlanillas = async (req, res) => {
  try {
    const [filas] = await pool.execute(
      `${CONSULTA_CONQUISTADORES} AND u.estado = 'ACTIVO'
       ORDER BY u.nombre_completo, u.id`
    );
    return res.json({
      dias_vigencia: DIAS_VIGENCIA,
      conquistadores: filas.map((fila) => ({ ...conquistadorPublico(fila), planilla: resumenPlanilla(fila) }))
    });
  } catch (error) {
    return responderError(res, error, 'GET /api/director/planillas-medicas');
  }
};

/**
 * GET /api/director/planillas-medicas/:usuarioId
 * El conquistador y su planilla (fecha, quién la subió y la lista de páginas), o planilla null.
 */
const obtenerPlanilla = async (req, res) => {
  const id = parsearId(req.params.usuarioId);
  if (!id) return res.status(400).json({ mensaje: 'El identificador del conquistador no es válido' });

  try {
    const fila = await buscarConquistador(pool, id);
    const planilla = await detallePlanilla(pool, id);
    return res.json({
      dias_vigencia: DIAS_VIGENCIA,
      conquistador: conquistadorPublico(fila),
      planilla: planilla && planilla.paginas.length > 0 ? planilla : null
    });
  } catch (error) {
    return responderError(res, error, 'GET /api/director/planillas-medicas/:usuarioId');
  }
};

/**
 * POST /api/director/planillas-medicas/:usuarioId/paginas?fecha=YYYY-MM-DD
 * Agrega una página a la planilla. El cuerpo es el archivo (PDF, JPEG, PNG o WebP).
 * Si la planilla no existía se crea con la fecha indicada (obligatoria en ese caso).
 */
const agregarPagina = async (req, res) => {
  const id = parsearId(req.params.usuarioId);
  if (!id) return res.status(400).json({ mensaje: 'El identificador del conquistador no es válido' });

  const contenido = Buffer.isBuffer(req.body) ? req.body : null;
  if (!contenido || contenido.length === 0) {
    return res.status(400).json({ mensaje: 'Enviá la planilla como PDF o como foto (JPG, PNG o WebP)' });
  }
  if (contenido.length > TAMANO_MAXIMO) {
    return res.status(413).json({ mensaje: 'El archivo pesa más de 5 MB. Probá escanearlo en menor calidad o subí fotos.' });
  }
  const tipo = detectarTipo(contenido);
  if (!tipo) {
    return res.status(400).json({ mensaje: 'El archivo no es un PDF ni una imagen JPG, PNG o WebP' });
  }

  const fechaPedida = req.query.fecha === undefined ? undefined : parsearFecha(req.query.fecha);
  if (fechaPedida === null) {
    return res.status(400).json({ mensaje: 'La fecha de la planilla no es válida' });
  }

  const conexion = await pool.getConnection();
  try {
    await conexion.beginTransaction();
    await buscarConquistador(conexion, id);

    const [existentes] = await conexion.execute(
      'SELECT usuario_id FROM planillas_medicas WHERE usuario_id = ? FOR UPDATE',
      [id]
    );
    if (existentes.length === 0) {
      if (!fechaPedida) throw crearError(400, 'Indicá la fecha de la planilla');
      await conexion.execute(
        'INSERT INTO planillas_medicas (usuario_id, fecha, subida_por) VALUES (?, ?, ?)',
        [id, fechaPedida, req.auth.userId]
      );
    } else {
      const [[{ cantidad }]] = await conexion.execute(
        'SELECT COUNT(*) AS cantidad FROM planillas_medicas_paginas WHERE usuario_id = ?',
        [id]
      );
      if (Number(cantidad) >= PAGINAS_MAXIMAS) {
        throw crearError(409, `La planilla ya tiene ${PAGINAS_MAXIMAS} páginas`);
      }
      await conexion.execute(
        `UPDATE planillas_medicas
         SET subida_por = ?, fecha = COALESCE(?, fecha), actualizada_en = CURRENT_TIMESTAMP(3)
         WHERE usuario_id = ?`,
        [req.auth.userId, fechaPedida || null, id]
      );
    }

    await conexion.execute(
      'INSERT INTO planillas_medicas_paginas (usuario_id, contenido, tipo, tamano) VALUES (?, ?, ?, ?)',
      [id, contenido, tipo, contenido.length]
    );
    await conexion.commit();

    return res.status(201).json({ mensaje: 'Página agregada', planilla: await detallePlanilla(pool, id) });
  } catch (error) {
    await conexion.rollback();
    return responderError(res, error, 'POST /api/director/planillas-medicas/:usuarioId/paginas');
  } finally {
    conexion.release();
  }
};

/**
 * PATCH /api/director/planillas-medicas/:usuarioId
 * Body: { fecha: 'YYYY-MM-DD' }. Corrige la fecha de la planilla.
 */
const editarPlanilla = async (req, res) => {
  const id = parsearId(req.params.usuarioId);
  if (!id) return res.status(400).json({ mensaje: 'El identificador del conquistador no es válido' });
  const fecha = parsearFecha(req.body?.fecha);
  if (!fecha) return res.status(400).json({ mensaje: 'La fecha de la planilla no es válida' });

  try {
    await buscarConquistador(pool, id);
    const [resultado] = await pool.execute(
      'UPDATE planillas_medicas SET fecha = ?, subida_por = ? WHERE usuario_id = ?',
      [fecha, req.auth.userId, id]
    );
    if (resultado.affectedRows === 0) throw crearError(404, 'Ese conquistador todavía no tiene planilla médica');
    return res.json({ mensaje: 'Fecha actualizada', planilla: await detallePlanilla(pool, id) });
  } catch (error) {
    return responderError(res, error, 'PATCH /api/director/planillas-medicas/:usuarioId');
  }
};

/**
 * GET /api/director/planillas-medicas/:usuarioId/paginas/:paginaId
 * El archivo de una página. No se guarda en caché del navegador.
 */
const verPagina = async (req, res) => {
  const id = parsearId(req.params.usuarioId);
  const paginaId = parsearId(req.params.paginaId);
  if (!id || !paginaId) return res.status(400).json({ mensaje: 'La página pedida no es válida' });

  try {
    const [filas] = await pool.execute(
      'SELECT contenido, tipo FROM planillas_medicas_paginas WHERE id = ? AND usuario_id = ?',
      [paginaId, id]
    );
    if (filas.length === 0) return res.status(404).json({ mensaje: 'No encontramos esa página de la planilla' });

    res.set({
      'Content-Type': filas[0].tipo,
      'Cache-Control': 'no-store',
      'Content-Disposition': 'inline',
      'X-Content-Type-Options': 'nosniff'
    });
    return res.send(filas[0].contenido);
  } catch (error) {
    return responderError(res, error, 'GET /api/director/planillas-medicas/:usuarioId/paginas/:paginaId');
  }
};

/**
 * DELETE /api/director/planillas-medicas/:usuarioId/paginas/:paginaId
 * Quita una página. Si era la última, la planilla queda borrada.
 */
const borrarPagina = async (req, res) => {
  const id = parsearId(req.params.usuarioId);
  const paginaId = parsearId(req.params.paginaId);
  if (!id || !paginaId) return res.status(400).json({ mensaje: 'La página pedida no es válida' });

  const conexion = await pool.getConnection();
  try {
    await conexion.beginTransaction();
    const [resultado] = await conexion.execute(
      'DELETE FROM planillas_medicas_paginas WHERE id = ? AND usuario_id = ?',
      [paginaId, id]
    );
    if (resultado.affectedRows === 0) throw crearError(404, 'No encontramos esa página de la planilla');
    const [[{ cantidad }]] = await conexion.execute(
      'SELECT COUNT(*) AS cantidad FROM planillas_medicas_paginas WHERE usuario_id = ?',
      [id]
    );
    if (Number(cantidad) === 0) {
      await conexion.execute('DELETE FROM planillas_medicas WHERE usuario_id = ?', [id]);
    } else {
      await conexion.execute(
        'UPDATE planillas_medicas SET subida_por = ?, actualizada_en = CURRENT_TIMESTAMP(3) WHERE usuario_id = ?',
        [req.auth.userId, id]
      );
    }
    await conexion.commit();
    const planilla = Number(cantidad) === 0 ? null : await detallePlanilla(pool, id);
    return res.json({ mensaje: 'Página quitada', planilla });
  } catch (error) {
    await conexion.rollback();
    return responderError(res, error, 'DELETE /api/director/planillas-medicas/:usuarioId/paginas/:paginaId');
  } finally {
    conexion.release();
  }
};

/**
 * DELETE /api/director/planillas-medicas/:usuarioId
 * Borra la planilla completa (por ejemplo, para cargar la del año nuevo).
 */
const borrarPlanilla = async (req, res) => {
  const id = parsearId(req.params.usuarioId);
  if (!id) return res.status(400).json({ mensaje: 'El identificador del conquistador no es válido' });

  try {
    await buscarConquistador(pool, id);
    await pool.execute('DELETE FROM planillas_medicas WHERE usuario_id = ?', [id]);
    return res.json({ mensaje: 'Planilla borrada', planilla: null });
  } catch (error) {
    return responderError(res, error, 'DELETE /api/director/planillas-medicas/:usuarioId');
  }
};

module.exports = {
  TAMANO_MAXIMO,
  listarPlanillas,
  obtenerPlanilla,
  agregarPagina,
  editarPlanilla,
  verPagina,
  borrarPagina,
  borrarPlanilla
};
