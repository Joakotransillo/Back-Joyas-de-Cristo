const pool = require('../config/db');

// Roles que pueden ver el desarrollo de las preguntas (material de evaluación).
const ROLES_CON_DESARROLLO = new Set(['CONSEJERO', 'DIRECTOR']);

// Orden dentro de una categoría: por código (EN001, EN002…); las que no tienen código van al final, por nombre.
const ORDEN_POR_CODIGO = 'e.codigo IS NULL, e.codigo, e.nombre';

/**
 * GET /api/especialidades/categorias
 * Las categorías del manual en su orden, con cuántas especialidades tiene cada una
 * y cuántas completó el usuario autenticado.
 */
const listarCategorias = async (req, res) => {
  try {
    const [filas] = await pool.execute(
      `SELECT
        c.id, c.sigla, c.nombre, c.color, c.orden,
        COUNT(e.id) AS total,
        COUNT(eu.id) AS completadas
      FROM categorias_especialidad AS c
      LEFT JOIN especialidades AS e
        ON e.categoria_id = c.id
      LEFT JOIN especialidades_usuario AS eu
        ON eu.especialidad_id = e.id
       AND eu.usuario_id = ?
      GROUP BY c.id, c.sigla, c.nombre, c.color, c.orden
      ORDER BY c.orden`,
      [req.auth.userId]
    );

    return res.json({
      categorias: filas.map((fila) => ({
        id: fila.id,
        sigla: fila.sigla,
        nombre: fila.nombre,
        color: fila.color,
        orden: fila.orden,
        total: Number(fila.total),
        completadas: Number(fila.completadas)
      }))
    });
  } catch (error) {
    console.error('Error en GET /api/especialidades/categorias:', error);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

/**
 * GET /api/especialidades?categoria=EN
 * Catálogo con el estado del usuario autenticado (completada o no), ordenado por categoría y código.
 * Con ?categoria=<sigla> devuelve solo esa categoría, y sus datos en "categoria".
 */
const listarEspecialidades = async (req, res) => {
  const sigla = typeof req.query.categoria === 'string' ? req.query.categoria.trim().toUpperCase() : '';

  try {
    let categoria = null;
    if (sigla) {
      const [categorias] = await pool.execute(
        'SELECT id, sigla, nombre, color FROM categorias_especialidad WHERE sigla = ?',
        [sigla]
      );
      if (categorias.length === 0) {
        return res.status(404).json({ mensaje: 'No encontramos esa categoría de especialidades' });
      }
      categoria = categorias[0];
    }

    const [filas] = await pool.execute(
      `SELECT
        e.id, e.nombre, e.codigo, e.insignia_url,
        c.sigla AS categoria_sigla, c.nombre AS categoria_nombre, c.color AS categoria_color,
        COUNT(DISTINCT p.id) AS total_preguntas,
        eu.fecha_completado
      FROM especialidades AS e
      JOIN categorias_especialidad AS c
        ON c.id = e.categoria_id
      LEFT JOIN preguntas_especialidad AS p
        ON p.especialidad_id = e.id
      LEFT JOIN especialidades_usuario AS eu
        ON eu.especialidad_id = e.id
       AND eu.usuario_id = ?
      ${categoria ? 'WHERE e.categoria_id = ?' : ''}
      GROUP BY e.id, e.nombre, e.codigo, e.insignia_url, c.sigla, c.nombre, c.color, c.orden, eu.fecha_completado
      ORDER BY c.orden, ${ORDEN_POR_CODIGO}`,
      categoria ? [req.auth.userId, categoria.id] : [req.auth.userId]
    );

    return res.json({
      categoria,
      especialidades: filas.map((fila) => ({
        id: fila.id,
        nombre: fila.nombre,
        codigo: fila.codigo,
        // "categoria" sigue siendo el nombre, como antes; la sigla y el color van aparte.
        categoria: fila.categoria_nombre,
        categoria_sigla: fila.categoria_sigla,
        categoria_color: fila.categoria_color,
        insignia_url: fila.insignia_url,
        total_preguntas: Number(fila.total_preguntas),
        completada: fila.fecha_completado !== null,
        fecha_completado: fila.fecha_completado
      }))
    });
  } catch (error) {
    console.error('Error en GET /api/especialidades:', error);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

/**
 * GET /api/especialidades/:id
 * Ficha de la especialidad con sus preguntas. El desarrollo solo se incluye para consejeros y dirección.
 */
const obtenerEspecialidad = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1) {
    return res.status(400).json({ mensaje: 'El identificador de la especialidad no es válido' });
  }

  const veDesarrollo = ROLES_CON_DESARROLLO.has(req.auth.rol);

  try {
    const [especialidades] = await pool.execute(
      `SELECT e.id, e.nombre, e.codigo, e.nivel, e.anio, e.institucion, e.nota, e.insignia_url,
              c.sigla AS categoria_sigla, c.nombre AS categoria_nombre, c.color AS categoria_color,
              eu.fecha_completado
       FROM especialidades AS e
       JOIN categorias_especialidad AS c
         ON c.id = e.categoria_id
       LEFT JOIN especialidades_usuario AS eu
         ON eu.especialidad_id = e.id
        AND eu.usuario_id = ?
       WHERE e.id = ?`,
      [req.auth.userId, id]
    );

    if (especialidades.length === 0) {
      return res.status(404).json({ mensaje: 'No encontramos esa especialidad' });
    }

    const [preguntas] = await pool.execute(
      `SELECT id, numero, pregunta, desarrollo
       FROM preguntas_especialidad
       WHERE especialidad_id = ?
       ORDER BY numero`,
      [id]
    );

    const especialidad = especialidades[0];
    const respuesta = {
      id: especialidad.id,
      nombre: especialidad.nombre,
      codigo: especialidad.codigo,
      nivel: especialidad.nivel,
      anio: especialidad.anio,
      institucion: especialidad.institucion,
      nota: especialidad.nota,
      categoria: especialidad.categoria_nombre,
      categoria_sigla: especialidad.categoria_sigla,
      categoria_color: especialidad.categoria_color,
      insignia_url: especialidad.insignia_url,
      completada: especialidad.fecha_completado !== null,
      fecha_completado: especialidad.fecha_completado,
      preguntas: preguntas.map((pregunta) => {
        const item = { id: pregunta.id, numero: pregunta.numero, pregunta: pregunta.pregunta };
        if (veDesarrollo) item.desarrollo = pregunta.desarrollo;
        return item;
      })
    };

    if (veDesarrollo) {
      respuesta.desarrollada = preguntas.some((pregunta) => Boolean(pregunta.desarrollo && pregunta.desarrollo.trim()));
    }

    return res.json(respuesta);
  } catch (error) {
    console.error('Error en GET /api/especialidades/:id:', error);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

module.exports = { listarCategorias, listarEspecialidades, obtenerEspecialidad };
