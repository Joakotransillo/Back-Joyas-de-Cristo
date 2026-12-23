const pool = require('../config/db');
const { ErrorEditor, idValido, textoLimpio, direccionValida, enTransaccion } = require('../utils/editor');
const { tipoDeImagen } = require('../utils/imagenes');

// Editor de especialidades: solo la dirección. Cada cambio devuelve la especialidad completa,
// así la pantalla queda igual a lo que está guardado.

const LARGO_NOMBRE = 100;
const LARGO_INSTITUCION = 120;
const LARGO_NOTA = 4000;
const LARGO_PUNTO = 5000;
const LARGO_DESARROLLO = 10000;

const responderError = (res, error, contexto) => {
  if (error instanceof ErrorEditor) return res.status(error.status).json({ mensaje: error.message });
  if (error?.code === 'ER_DUP_ENTRY') {
    const porCodigo = String(error.sqlMessage || '').includes('uq_especialidades_codigo');
    return res.status(409).json({
      mensaje: porCodigo ? 'Ya hay una especialidad con ese código' : 'Ya hay una especialidad con ese nombre en esa categoría'
    });
  }
  console.error(`Error al ${contexto}:`, error);
  return res.status(500).json({ mensaje: 'Error interno del servidor' });
};

const urlDelParche = (id, version) => `/api/especialidades/${id}/parche?v=${version}`;

/** Ficha completa para el editor, con cuántas personas la tienen aprobada. */
const armarEspecialidad = async (id) => {
  const [filas] = await pool.execute(
    `SELECT e.id, e.nombre, e.codigo, e.nivel, e.anio, e.institucion, e.nota, e.insignia_url, e.categoria_id,
            c.sigla AS categoria_sigla, c.nombre AS categoria, c.color AS categoria_color,
            (SELECT COUNT(*) FROM especialidades_usuario AS eu WHERE eu.especialidad_id = e.id) AS aprobadas
     FROM especialidades AS e
     JOIN categorias_especialidad AS c ON c.id = e.categoria_id
     WHERE e.id = ?`,
    [id]
  );
  if (filas.length === 0) throw new ErrorEditor(404, 'No encontramos esa especialidad');
  const [puntos] = await pool.execute(
    'SELECT id, numero, pregunta, desarrollo FROM preguntas_especialidad WHERE especialidad_id = ? ORDER BY numero',
    [id]
  );
  return {
    especialidad: {
      ...filas[0],
      aprobadas: Number(filas[0].aprobadas),
      parche_subido: String(filas[0].insignia_url || '').startsWith('/api/'),
      puntos
    }
  };
};

const textoOpcional = (valor, largo, campo) => {
  const texto = textoLimpio(valor);
  if (texto.length > largo) throw new ErrorEditor(400, `${campo} puede tener hasta ${largo} caracteres`);
  return texto || null;
};

const enteroOpcional = (valor, minimo, maximo, mensaje) => {
  if (valor === null || valor === undefined || valor === '') return null;
  const numero = Number(valor);
  if (!Number.isInteger(numero) || numero < minimo || numero > maximo) throw new ErrorEditor(400, mensaje);
  return numero;
};

/** Valida los datos de la ficha. El código lleva la sigla de su categoría (EN001), como en el manual. */
const validarFicha = async (cuerpo) => {
  const nombre = textoLimpio(cuerpo?.nombre).replace(/\s+/g, ' ');
  if (!nombre) throw new ErrorEditor(400, 'Escribí el nombre de la especialidad');
  if (nombre.length > LARGO_NOMBRE) throw new ErrorEditor(400, `El nombre puede tener hasta ${LARGO_NOMBRE} caracteres`);

  const categoriaId = idValido(cuerpo?.categoria_id);
  if (!categoriaId) throw new ErrorEditor(400, 'Elegí la categoría');
  const [categorias] = await pool.execute('SELECT id, sigla FROM categorias_especialidad WHERE id = ?', [categoriaId]);
  if (categorias.length === 0) throw new ErrorEditor(400, 'Esa categoría no existe');

  const { sigla } = categorias[0];
  const codigo = textoLimpio(cuerpo?.codigo).replace(/\s+/g, '').toUpperCase() || null;
  if (codigo && !(codigo.startsWith(sigla) && /^\d{3}$/.test(codigo.slice(sigla.length)))) {
    throw new ErrorEditor(400, `El código de esta categoría es ${sigla} y tres números, por ejemplo ${sigla}001`);
  }

  const esteAnio = new Date().getFullYear();
  return {
    nombre,
    codigo,
    categoriaId,
    nivel: enteroOpcional(cuerpo?.nivel, 1, 3, 'El nivel es 1, 2 o 3'),
    anio: enteroOpcional(cuerpo?.anio, 1900, esteAnio, `El año va entre 1900 y ${esteAnio}`),
    institucion: textoOpcional(cuerpo?.institucion, LARGO_INSTITUCION, 'La institución'),
    nota: textoOpcional(cuerpo?.nota, LARGO_NOTA, 'La nota')
  };
};

const validarPunto = (cuerpo) => {
  const pregunta = textoLimpio(cuerpo?.pregunta);
  if (!pregunta) throw new ErrorEditor(400, 'Escribí el punto');
  if (pregunta.length > LARGO_PUNTO) throw new ErrorEditor(400, `El punto puede tener hasta ${LARGO_PUNTO} caracteres`);
  return { pregunta, desarrollo: textoOpcional(cuerpo?.desarrollo, LARGO_DESARROLLO, 'El desarrollo') };
};

/** Bloquea la especialidad para que dos cambios a la vez no choquen. */
const especialidadBloqueada = async (conexion, id) => {
  const [filas] = await conexion.execute('SELECT id, insignia_url FROM especialidades WHERE id = ? FOR UPDATE', [id]);
  if (filas.length === 0) throw new ErrorEditor(404, 'No encontramos esa especialidad');
  return filas[0];
};

/** El punto, después de bloquear su especialidad (así el orden no cambia mientras se renumera). */
const puntoBloqueado = async (conexion, puntoId) => {
  const buscar = 'SELECT id, especialidad_id, numero FROM preguntas_especialidad WHERE id = ?';
  const [filas] = await conexion.execute(buscar, [puntoId]);
  if (filas.length === 0) throw new ErrorEditor(404, 'No encontramos ese punto');
  await especialidadBloqueada(conexion, filas[0].especialidad_id);
  const [actuales] = await conexion.execute(`${buscar} FOR UPDATE`, [puntoId]);
  if (actuales.length === 0) throw new ErrorEditor(404, 'No encontramos ese punto');
  return actuales[0];
};

// GET /api/especialidades/:id/editar
const obtenerParaEditar = async (req, res) => {
  const id = idValido(req.params.id);
  if (!id) return res.status(400).json({ mensaje: 'Especialidad inválida' });
  try {
    return res.json(await armarEspecialidad(id));
  } catch (error) {
    return responderError(res, error, 'ver la especialidad para editar');
  }
};

// POST /api/especialidades
const crearEspecialidad = async (req, res) => {
  try {
    const f = await validarFicha(req.body);
    const [resultado] = await pool.execute(
      `INSERT INTO especialidades (nombre, codigo, categoria_id, nivel, anio, institucion, nota)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [f.nombre, f.codigo, f.categoriaId, f.nivel, f.anio, f.institucion, f.nota]
    );
    return res.status(201).json(await armarEspecialidad(resultado.insertId));
  } catch (error) {
    return responderError(res, error, 'crear una especialidad');
  }
};

// PATCH /api/especialidades/:id  (la ficha completa)
const editarEspecialidad = async (req, res) => {
  const id = idValido(req.params.id);
  if (!id) return res.status(400).json({ mensaje: 'Especialidad inválida' });
  try {
    const f = await validarFicha(req.body);
    await pool.execute(
      `UPDATE especialidades
       SET nombre = ?, codigo = ?, categoria_id = ?, nivel = ?, anio = ?, institucion = ?, nota = ?
       WHERE id = ?`,
      [f.nombre, f.codigo, f.categoriaId, f.nivel, f.anio, f.institucion, f.nota, id]
    );
    // Si no existe, armarEspecialidad responde 404.
    return res.json(await armarEspecialidad(id));
  } catch (error) {
    return responderError(res, error, 'editar una especialidad');
  }
};

// DELETE /api/especialidades/:id  (quienes la tenían aprobada la pierden)
const borrarEspecialidad = async (req, res) => {
  const id = idValido(req.params.id);
  if (!id) return res.status(400).json({ mensaje: 'Especialidad inválida' });
  try {
    const [resultado] = await pool.execute('DELETE FROM especialidades WHERE id = ?', [id]);
    if (resultado.affectedRows === 0) throw new ErrorEditor(404, 'No encontramos esa especialidad');
    return res.json({ mensaje: 'Especialidad borrada' });
  } catch (error) {
    return responderError(res, error, 'borrar una especialidad');
  }
};

// POST /api/especialidades/:id/puntos  { pregunta, desarrollo }
const crearPunto = async (req, res) => {
  const id = idValido(req.params.id);
  if (!id) return res.status(400).json({ mensaje: 'Especialidad inválida' });
  try {
    const punto = validarPunto(req.body);
    await enTransaccion(async (conexion) => {
      await especialidadBloqueada(conexion, id);
      await conexion.execute(
        `INSERT INTO preguntas_especialidad (especialidad_id, numero, pregunta, desarrollo)
         SELECT ?, COALESCE(MAX(numero), 0) + 1, ?, ? FROM preguntas_especialidad WHERE especialidad_id = ?`,
        [id, punto.pregunta, punto.desarrollo, id]
      );
    });
    return res.status(201).json(await armarEspecialidad(id));
  } catch (error) {
    return responderError(res, error, 'agregar un punto');
  }
};

// PATCH /api/especialidades/puntos/:id  { pregunta, desarrollo }
const editarPunto = async (req, res) => {
  const puntoId = idValido(req.params.id);
  if (!puntoId) return res.status(400).json({ mensaje: 'Punto inválido' });
  try {
    const punto = validarPunto(req.body);
    const actual = await enTransaccion(async (conexion) => {
      const fila = await puntoBloqueado(conexion, puntoId);
      await conexion.execute(
        'UPDATE preguntas_especialidad SET pregunta = ?, desarrollo = ? WHERE id = ?',
        [punto.pregunta, punto.desarrollo, puntoId]
      );
      return fila;
    });
    return res.json(await armarEspecialidad(actual.especialidad_id));
  } catch (error) {
    return responderError(res, error, 'editar un punto');
  }
};

// DELETE /api/especialidades/puntos/:id
const borrarPunto = async (req, res) => {
  const puntoId = idValido(req.params.id);
  if (!puntoId) return res.status(400).json({ mensaje: 'Punto inválido' });
  try {
    const actual = await enTransaccion(async (conexion) => {
      const fila = await puntoBloqueado(conexion, puntoId);
      await conexion.execute('DELETE FROM preguntas_especialidad WHERE id = ?', [puntoId]);
      // Los que venían después suben un lugar (en orden, para no chocar con el índice único).
      await conexion.execute(
        'UPDATE preguntas_especialidad SET numero = numero - 1 WHERE especialidad_id = ? AND numero > ? ORDER BY numero',
        [fila.especialidad_id, fila.numero]
      );
      return fila;
    });
    return res.json(await armarEspecialidad(actual.especialidad_id));
  } catch (error) {
    return responderError(res, error, 'borrar un punto');
  }
};

// POST /api/especialidades/puntos/:id/mover  { direccion: 'arriba' | 'abajo' }
const moverPunto = async (req, res) => {
  const puntoId = idValido(req.params.id);
  const direccion = direccionValida(req.body?.direccion);
  if (!puntoId || !direccion) return res.status(400).json({ mensaje: 'Indicá el punto y si va arriba o abajo' });
  try {
    const actual = await enTransaccion(async (conexion) => {
      const fila = await puntoBloqueado(conexion, puntoId);
      const [vecinos] = await conexion.execute(
        `SELECT id, numero FROM preguntas_especialidad
         WHERE especialidad_id = ? AND numero ${direccion === 'arriba' ? '<' : '>'} ?
         ORDER BY numero ${direccion === 'arriba' ? 'DESC' : 'ASC'} LIMIT 1`,
        [fila.especialidad_id, fila.numero]
      );
      if (vecinos.length === 0) return fila;
      const vecino = vecinos[0];
      // Intercambio en tres pasos por el índice único (especialidad, número).
      const numerar = 'UPDATE preguntas_especialidad SET numero = ? WHERE id = ?';
      await conexion.execute(numerar, [-fila.numero, fila.id]);
      await conexion.execute(numerar, [fila.numero, vecino.id]);
      await conexion.execute(numerar, [vecino.numero, fila.id]);
      return fila;
    });
    return res.json(await armarEspecialidad(actual.especialidad_id));
  } catch (error) {
    return responderError(res, error, 'mover un punto');
  }
};

// GET /api/especialidades/:id/parche  (cualquiera con sesión)
const verParche = async (req, res) => {
  const id = idValido(req.params.id);
  if (!id) return res.status(400).json({ mensaje: 'Especialidad inválida' });
  try {
    const [filas] = await pool.execute('SELECT imagen, tipo FROM especialidades_parches WHERE especialidad_id = ?', [id]);
    if (filas.length === 0 || !filas[0].imagen) return res.status(404).json({ mensaje: 'Esa especialidad no tiene un parche subido' });
    res.set({
      'Content-Type': filas[0].tipo,
      // La URL lleva la versión (?v=): si cambia el parche, cambia la URL.
      'Cache-Control': 'private, max-age=604800',
      'X-Content-Type-Options': 'nosniff'
    });
    return res.send(filas[0].imagen);
  } catch (error) {
    return responderError(res, error, 'ver un parche');
  }
};

// PUT /api/especialidades/:id/parche  (la imagen cruda: JPG, PNG o WebP, hasta 1 MB)
const cambiarParche = async (req, res) => {
  const id = idValido(req.params.id);
  if (!id) return res.status(400).json({ mensaje: 'Especialidad inválida' });
  const imagen = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  const tipo = tipoDeImagen(imagen);
  if (!tipo) return res.status(400).json({ mensaje: 'El parche tiene que ser una imagen JPG, PNG o WebP' });
  try {
    await enTransaccion(async (conexion) => {
      const { insignia_url: original } = await especialidadBloqueada(conexion, id);
      // La foto del manual se guarda la primera vez; después solo cambian la imagen y la versión.
      await conexion.execute(
        `INSERT INTO especialidades_parches (especialidad_id, imagen, tipo, version, insignia_original)
         VALUES (?, ?, ?, 1, ?)
         ON DUPLICATE KEY UPDATE imagen = VALUES(imagen), tipo = VALUES(tipo), version = version + 1`,
        [id, imagen, tipo, original]
      );
      const [[{ version }]] = await conexion.execute('SELECT version FROM especialidades_parches WHERE especialidad_id = ?', [id]);
      await conexion.execute('UPDATE especialidades SET insignia_url = ? WHERE id = ?', [urlDelParche(id, version), id]);
    });
    return res.json(await armarEspecialidad(id));
  } catch (error) {
    return responderError(res, error, 'cambiar un parche');
  }
};

// DELETE /api/especialidades/:id/parche  (vuelve al parche del manual, si tenía)
const quitarParche = async (req, res) => {
  const id = idValido(req.params.id);
  if (!id) return res.status(400).json({ mensaje: 'Especialidad inválida' });
  try {
    await enTransaccion(async (conexion) => {
      await especialidadBloqueada(conexion, id);
      const [filas] = await conexion.execute(
        'SELECT insignia_original FROM especialidades_parches WHERE especialidad_id = ? AND imagen IS NOT NULL',
        [id]
      );
      if (filas.length === 0) return;
      await conexion.execute('UPDATE especialidades_parches SET imagen = NULL, tipo = NULL WHERE especialidad_id = ?', [id]);
      await conexion.execute('UPDATE especialidades SET insignia_url = ? WHERE id = ?', [filas[0].insignia_original, id]);
    });
    return res.json(await armarEspecialidad(id));
  } catch (error) {
    return responderError(res, error, 'quitar un parche');
  }
};

module.exports = {
  obtenerParaEditar,
  crearEspecialidad,
  editarEspecialidad,
  borrarEspecialidad,
  crearPunto,
  editarPunto,
  borrarPunto,
  moverPunto,
  verParche,
  cambiarParche,
  quitarParche
};
