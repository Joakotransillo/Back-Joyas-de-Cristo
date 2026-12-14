const pool = require('../config/db');

// Biblioteca (libros en PDF guardados en la base) y videoteca (videos de YouTube).
// La ve cualquiera del club con cuenta; cargan, editan y borran la dirección y el secretario.

const TAMANO_MAXIMO = 15 * 1024 * 1024;
// La portada la achica el front (unos 50 KB); el tope deja margen.
const TAMANO_MAXIMO_PORTADA = 1024 * 1024;
const SECCIONES = ['LIBROS', 'VIDEOS'];

const crearError = (status, mensaje) => Object.assign(new Error(mensaje), { status });

const responderError = (res, error, ruta) => {
  if (error.status) return res.status(error.status).json({ mensaje: error.message });
  console.error(`Error en ${ruta}:`, error);
  return res.status(500).json({ mensaje: 'Error interno del servidor' });
};

const puedeEditar = (auth) => auth?.rol === 'DIRECTOR' || auth?.esSecretario === true;

const parsearId = (valor) => {
  const id = Number(valor);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
};

// Texto obligatorio (recortado) de hasta `maximo` caracteres.
const textoObligatorio = (valor, maximo, mensaje) => {
  if (typeof valor !== 'string') throw crearError(400, mensaje);
  const texto = valor.trim().replace(/\s+/g, ' ');
  if (texto.length === 0 || texto.length > maximo) throw crearError(400, mensaje);
  return texto;
};

// Texto optativo: vacío pasa a null.
const textoOptativo = (valor, maximo, mensaje) => {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== 'string') throw crearError(400, mensaje);
  const texto = valor.trim();
  if (texto.length > maximo) throw crearError(400, mensaje);
  return texto.length === 0 ? null : texto;
};

/**
 * Saca el identificador de un enlace de YouTube: youtube.com/watch?v=, youtu.be/,
 * /shorts/, /live/ o /embed/. También acepta el identificador solo (11 caracteres).
 */
const extraerIdYoutube = (texto) => {
  const valor = typeof texto === 'string' ? texto.trim() : '';
  if (/^[\w-]{11}$/.test(valor)) return valor;

  let url;
  try {
    url = new URL(/^https?:\/\//i.test(valor) ? valor : 'https://' + valor);
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase().replace(/^(www\.|m\.|music\.)/, '');
  let id = null;
  if (host === 'youtu.be') {
    id = url.pathname.split('/')[1];
  } else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (url.pathname === '/watch') id = url.searchParams.get('v');
    else id = url.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/?#]+)/)?.[1] || null;
  }
  return id && /^[\w-]{11}$/.test(id) ? id : null;
};

// La categoría tiene que existir y ser de la sección que corresponde.
const buscarCategoria = async (conexion, categoriaId, seccion) => {
  const id = parsearId(categoriaId);
  if (!id) throw crearError(400, 'Elegí una categoría');
  const [filas] = await conexion.execute('SELECT id, seccion FROM biblioteca_categorias WHERE id = ?', [id]);
  if (filas.length === 0 || filas[0].seccion !== seccion) {
    throw crearError(400, seccion === 'LIBROS' ? 'Esa categoría no es de la biblioteca' : 'Esa categoría no es de la videoteca');
  }
  return id;
};

// El tipo de imagen se deduce de los primeros bytes, no del encabezado que manda el cliente.
const tipoDeImagen = (buffer) => {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return 'image/png';
  }
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  return null;
};

// Columnas del libro sin los archivos. portada_version es null si no tiene portada.
const COLUMNAS_LIBRO = `id, categoria_id, titulo, descripcion, tamano, creado_en,
  IF(portada IS NULL, NULL, portada_version) AS portada_version`;

const libroPublico = (fila) => ({
  id: fila.id,
  categoria_id: fila.categoria_id,
  titulo: fila.titulo,
  descripcion: fila.descripcion,
  tamano: fila.tamano,
  portada_version: fila.portada_version === null || fila.portada_version === undefined ? null : Number(fila.portada_version),
  creado_en: fila.creado_en
});

const videoPublico = (fila) => ({
  id: fila.id,
  categoria_id: fila.categoria_id,
  titulo: fila.titulo,
  descripcion: fila.descripcion,
  youtube_id: fila.youtube_id,
  creado_en: fila.creado_en
});

/**
 * GET /api/biblioteca
 * Categorías, libros (sin el archivo) y videos.
 */
const obtenerBiblioteca = async (req, res) => {
  try {
    const [categorias] = await pool.execute(
      `SELECT id, seccion, nombre, orden FROM biblioteca_categorias
       ORDER BY seccion, orden, nombre`
    );
    const [libros] = await pool.execute(
      `SELECT ${COLUMNAS_LIBRO}
       FROM biblioteca_libros ORDER BY creado_en DESC, id DESC`
    );
    const [videos] = await pool.execute(
      `SELECT id, categoria_id, titulo, descripcion, youtube_id, creado_en
       FROM videoteca_videos ORDER BY creado_en DESC, id DESC`
    );
    return res.json({
      puede_editar: puedeEditar(req.auth),
      categorias,
      libros: libros.map(libroPublico),
      videos: videos.map(videoPublico)
    });
  } catch (error) {
    return responderError(res, error, 'GET /api/biblioteca');
  }
};

/**
 * GET /api/biblioteca/libros/:id/archivo
 * El PDF del libro.
 */
const verArchivoLibro = async (req, res) => {
  const id = parsearId(req.params.id);
  if (!id) return res.status(400).json({ mensaje: 'El libro pedido no es válido' });

  try {
    const [filas] = await pool.execute('SELECT titulo, archivo FROM biblioteca_libros WHERE id = ?', [id]);
    if (filas.length === 0) return res.status(404).json({ mensaje: 'No encontramos ese libro' });

    const nombre = filas[0].titulo.replace(/[\\/:*?"<>|\r\n]+/g, ' ').trim().slice(0, 100) || 'libro';
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(nombre + '.pdf')}`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    });
    return res.send(filas[0].archivo);
  } catch (error) {
    return responderError(res, error, 'GET /api/biblioteca/libros/:id/archivo');
  }
};

/**
 * POST /api/biblioteca/libros?titulo=&categoria_id=&descripcion=
 * Sube un libro: el cuerpo es el PDF (Content-Type: application/pdf); los datos van en la URL.
 */
const subirLibro = async (req, res) => {
  const contenido = Buffer.isBuffer(req.body) ? req.body : null;
  if (!contenido || contenido.length === 0) {
    return res.status(400).json({ mensaje: 'Elegí el libro en PDF' });
  }
  if (contenido.length > TAMANO_MAXIMO) {
    return res.status(413).json({ mensaje: 'El PDF pesa más de 15 MB. Probá con una versión comprimida.' });
  }
  if (contenido.toString('ascii', 0, 5) !== '%PDF-') {
    return res.status(400).json({ mensaje: 'El archivo no es un PDF' });
  }

  try {
    const titulo = textoObligatorio(req.query.titulo, 150, 'Escribí el título del libro (hasta 150 caracteres)');
    const descripcion = textoOptativo(req.query.descripcion, 500, 'La descripción puede tener hasta 500 caracteres');
    const categoriaId = await buscarCategoria(pool, req.query.categoria_id, 'LIBROS');

    const [resultado] = await pool.execute(
      `INSERT INTO biblioteca_libros (categoria_id, titulo, descripcion, archivo, tamano, subido_por)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [categoriaId, titulo, descripcion, contenido, contenido.length, req.auth.userId]
    );
    const [filas] = await pool.execute(
      `SELECT ${COLUMNAS_LIBRO} FROM biblioteca_libros WHERE id = ?`,
      [resultado.insertId]
    );
    return res.status(201).json({ libro: libroPublico(filas[0]) });
  } catch (error) {
    return responderError(res, error, 'POST /api/biblioteca/libros');
  }
};

/**
 * PATCH /api/biblioteca/libros/:id
 * Cambia título, descripción o categoría (el PDF no se cambia: se borra y se sube otro).
 */
const editarLibro = async (req, res) => {
  const id = parsearId(req.params.id);
  if (!id) return res.status(400).json({ mensaje: 'El libro pedido no es válido' });
  const cuerpo = req.body || {};

  try {
    const cambios = [];
    const valores = [];
    if (cuerpo.titulo !== undefined) {
      cambios.push('titulo = ?');
      valores.push(textoObligatorio(cuerpo.titulo, 150, 'Escribí el título del libro (hasta 150 caracteres)'));
    }
    if (cuerpo.descripcion !== undefined) {
      cambios.push('descripcion = ?');
      valores.push(textoOptativo(cuerpo.descripcion, 500, 'La descripción puede tener hasta 500 caracteres'));
    }
    if (cuerpo.categoria_id !== undefined) {
      cambios.push('categoria_id = ?');
      valores.push(await buscarCategoria(pool, cuerpo.categoria_id, 'LIBROS'));
    }
    if (cambios.length === 0) return res.status(400).json({ mensaje: 'No hay nada para cambiar' });

    const [resultado] = await pool.execute(
      `UPDATE biblioteca_libros SET ${cambios.join(', ')} WHERE id = ?`,
      [...valores, id]
    );
    if (resultado.affectedRows === 0) return res.status(404).json({ mensaje: 'No encontramos ese libro' });

    const [filas] = await pool.execute(
      `SELECT ${COLUMNAS_LIBRO} FROM biblioteca_libros WHERE id = ?`,
      [id]
    );
    return res.json({ libro: libroPublico(filas[0]) });
  } catch (error) {
    return responderError(res, error, 'PATCH /api/biblioteca/libros/:id');
  }
};

/**
 * GET /api/biblioteca/libros/:id/portada
 * La imagen de la portada (404 si el libro no tiene).
 */
const verPortadaLibro = async (req, res) => {
  const id = parsearId(req.params.id);
  if (!id) return res.status(400).json({ mensaje: 'El libro pedido no es válido' });
  try {
    const [filas] = await pool.execute('SELECT portada, portada_tipo FROM biblioteca_libros WHERE id = ?', [id]);
    if (filas.length === 0 || !filas[0].portada) return res.status(404).json({ mensaje: 'Ese libro no tiene portada' });
    res.set({
      'Content-Type': filas[0].portada_tipo,
      // La URL lleva la versión (?v=), así que se puede guardar: si cambia la portada, cambia la URL.
      'Cache-Control': 'private, max-age=604800',
      'X-Content-Type-Options': 'nosniff'
    });
    return res.send(filas[0].portada);
  } catch (error) {
    return responderError(res, error, 'GET /api/biblioteca/libros/:id/portada');
  }
};

/**
 * PUT /api/biblioteca/libros/:id/portada
 * Cambia la portada. El cuerpo es la imagen (JPG, PNG o WebP, hasta 1 MB).
 */
const cambiarPortadaLibro = async (req, res) => {
  const id = parsearId(req.params.id);
  if (!id) return res.status(400).json({ mensaje: 'El libro pedido no es válido' });
  const contenido = Buffer.isBuffer(req.body) ? req.body : null;
  if (!contenido || contenido.length === 0) return res.status(400).json({ mensaje: 'Elegí una imagen para la portada' });
  if (contenido.length > TAMANO_MAXIMO_PORTADA) return res.status(413).json({ mensaje: 'La portada pesa más de 1 MB' });
  const tipo = tipoDeImagen(contenido);
  if (!tipo) return res.status(400).json({ mensaje: 'La portada tiene que ser una imagen JPG, PNG o WebP' });

  try {
    const [resultado] = await pool.execute(
      `UPDATE biblioteca_libros
       SET portada = ?, portada_tipo = ?, portada_version = portada_version + 1
       WHERE id = ?`,
      [contenido, tipo, id]
    );
    if (resultado.affectedRows === 0) return res.status(404).json({ mensaje: 'No encontramos ese libro' });
    const [filas] = await pool.execute(`SELECT ${COLUMNAS_LIBRO} FROM biblioteca_libros WHERE id = ?`, [id]);
    return res.json({ libro: libroPublico(filas[0]) });
  } catch (error) {
    return responderError(res, error, 'PUT /api/biblioteca/libros/:id/portada');
  }
};

/** DELETE /api/biblioteca/libros/:id/portada — vuelve a la tapa de color. */
const quitarPortadaLibro = async (req, res) => {
  const id = parsearId(req.params.id);
  if (!id) return res.status(400).json({ mensaje: 'El libro pedido no es válido' });
  try {
    const [resultado] = await pool.execute(
      'UPDATE biblioteca_libros SET portada = NULL, portada_tipo = NULL WHERE id = ?',
      [id]
    );
    if (resultado.affectedRows === 0) return res.status(404).json({ mensaje: 'No encontramos ese libro' });
    const [filas] = await pool.execute(`SELECT ${COLUMNAS_LIBRO} FROM biblioteca_libros WHERE id = ?`, [id]);
    return res.json({ libro: libroPublico(filas[0]) });
  } catch (error) {
    return responderError(res, error, 'DELETE /api/biblioteca/libros/:id/portada');
  }
};

/** DELETE /api/biblioteca/libros/:id */
const borrarLibro = async (req, res) => {
  const id = parsearId(req.params.id);
  if (!id) return res.status(400).json({ mensaje: 'El libro pedido no es válido' });
  try {
    const [resultado] = await pool.execute('DELETE FROM biblioteca_libros WHERE id = ?', [id]);
    if (resultado.affectedRows === 0) return res.status(404).json({ mensaje: 'No encontramos ese libro' });
    return res.json({ mensaje: 'Libro borrado' });
  } catch (error) {
    return responderError(res, error, 'DELETE /api/biblioteca/libros/:id');
  }
};

/**
 * POST /api/biblioteca/videos
 * Body: { titulo, categoria_id, url, descripcion? }. `url` es el enlace de YouTube.
 */
const agregarVideo = async (req, res) => {
  const cuerpo = req.body || {};
  try {
    const titulo = textoObligatorio(cuerpo.titulo, 150, 'Escribí el título del video (hasta 150 caracteres)');
    const descripcion = textoOptativo(cuerpo.descripcion, 500, 'La descripción puede tener hasta 500 caracteres');
    const youtubeId = extraerIdYoutube(cuerpo.url);
    if (!youtubeId) throw crearError(400, 'Pegá un enlace de YouTube válido');
    const categoriaId = await buscarCategoria(pool, cuerpo.categoria_id, 'VIDEOS');

    const [resultado] = await pool.execute(
      `INSERT INTO videoteca_videos (categoria_id, titulo, descripcion, youtube_id, subido_por)
       VALUES (?, ?, ?, ?, ?)`,
      [categoriaId, titulo, descripcion, youtubeId, req.auth.userId]
    );
    const [filas] = await pool.execute(
      'SELECT id, categoria_id, titulo, descripcion, youtube_id, creado_en FROM videoteca_videos WHERE id = ?',
      [resultado.insertId]
    );
    return res.status(201).json({ video: videoPublico(filas[0]) });
  } catch (error) {
    return responderError(res, error, 'POST /api/biblioteca/videos');
  }
};

/** PATCH /api/biblioteca/videos/:id — título, descripción, categoría o enlace. */
const editarVideo = async (req, res) => {
  const id = parsearId(req.params.id);
  if (!id) return res.status(400).json({ mensaje: 'El video pedido no es válido' });
  const cuerpo = req.body || {};

  try {
    const cambios = [];
    const valores = [];
    if (cuerpo.titulo !== undefined) {
      cambios.push('titulo = ?');
      valores.push(textoObligatorio(cuerpo.titulo, 150, 'Escribí el título del video (hasta 150 caracteres)'));
    }
    if (cuerpo.descripcion !== undefined) {
      cambios.push('descripcion = ?');
      valores.push(textoOptativo(cuerpo.descripcion, 500, 'La descripción puede tener hasta 500 caracteres'));
    }
    if (cuerpo.url !== undefined) {
      const youtubeId = extraerIdYoutube(cuerpo.url);
      if (!youtubeId) throw crearError(400, 'Pegá un enlace de YouTube válido');
      cambios.push('youtube_id = ?');
      valores.push(youtubeId);
    }
    if (cuerpo.categoria_id !== undefined) {
      cambios.push('categoria_id = ?');
      valores.push(await buscarCategoria(pool, cuerpo.categoria_id, 'VIDEOS'));
    }
    if (cambios.length === 0) return res.status(400).json({ mensaje: 'No hay nada para cambiar' });

    const [resultado] = await pool.execute(
      `UPDATE videoteca_videos SET ${cambios.join(', ')} WHERE id = ?`,
      [...valores, id]
    );
    if (resultado.affectedRows === 0) return res.status(404).json({ mensaje: 'No encontramos ese video' });

    const [filas] = await pool.execute(
      'SELECT id, categoria_id, titulo, descripcion, youtube_id, creado_en FROM videoteca_videos WHERE id = ?',
      [id]
    );
    return res.json({ video: videoPublico(filas[0]) });
  } catch (error) {
    return responderError(res, error, 'PATCH /api/biblioteca/videos/:id');
  }
};

/** DELETE /api/biblioteca/videos/:id */
const borrarVideo = async (req, res) => {
  const id = parsearId(req.params.id);
  if (!id) return res.status(400).json({ mensaje: 'El video pedido no es válido' });
  try {
    const [resultado] = await pool.execute('DELETE FROM videoteca_videos WHERE id = ?', [id]);
    if (resultado.affectedRows === 0) return res.status(404).json({ mensaje: 'No encontramos ese video' });
    return res.json({ mensaje: 'Video borrado' });
  } catch (error) {
    return responderError(res, error, 'DELETE /api/biblioteca/videos/:id');
  }
};

/**
 * POST /api/biblioteca/categorias
 * Body: { seccion: 'LIBROS' | 'VIDEOS', nombre }. Va al final de su sección.
 */
const crearCategoria = async (req, res) => {
  const cuerpo = req.body || {};
  try {
    if (!SECCIONES.includes(cuerpo.seccion)) throw crearError(400, 'La sección tiene que ser LIBROS o VIDEOS');
    const nombre = textoObligatorio(cuerpo.nombre, 60, 'Escribí el nombre de la categoría (hasta 60 caracteres)');

    const [[{ siguiente }]] = await pool.execute(
      'SELECT COALESCE(MAX(orden), 0) + 1 AS siguiente FROM biblioteca_categorias WHERE seccion = ?',
      [cuerpo.seccion]
    );
    const [resultado] = await pool.execute(
      'INSERT INTO biblioteca_categorias (seccion, nombre, orden) VALUES (?, ?, ?)',
      [cuerpo.seccion, nombre, siguiente]
    );
    return res.status(201).json({
      categoria: { id: resultado.insertId, seccion: cuerpo.seccion, nombre, orden: Number(siguiente) }
    });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ mensaje: 'Ya hay una categoría con ese nombre' });
    }
    return responderError(res, error, 'POST /api/biblioteca/categorias');
  }
};

/** PATCH /api/biblioteca/categorias/:id — Body: { nombre }. */
const renombrarCategoria = async (req, res) => {
  const id = parsearId(req.params.id);
  if (!id) return res.status(400).json({ mensaje: 'La categoría pedida no es válida' });
  try {
    const nombre = textoObligatorio(req.body?.nombre, 60, 'Escribí el nombre de la categoría (hasta 60 caracteres)');
    const [resultado] = await pool.execute('UPDATE biblioteca_categorias SET nombre = ? WHERE id = ?', [nombre, id]);
    if (resultado.affectedRows === 0) return res.status(404).json({ mensaje: 'No encontramos esa categoría' });
    const [filas] = await pool.execute('SELECT id, seccion, nombre, orden FROM biblioteca_categorias WHERE id = ?', [id]);
    return res.json({ categoria: filas[0] });
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      return res.status(409).json({ mensaje: 'Ya hay una categoría con ese nombre' });
    }
    return responderError(res, error, 'PATCH /api/biblioteca/categorias/:id');
  }
};

/** DELETE /api/biblioteca/categorias/:id — solo si está vacía. */
const borrarCategoria = async (req, res) => {
  const id = parsearId(req.params.id);
  if (!id) return res.status(400).json({ mensaje: 'La categoría pedida no es válida' });
  try {
    const [[{ cantidad }]] = await pool.execute(
      `SELECT (SELECT COUNT(*) FROM biblioteca_libros WHERE categoria_id = ?)
            + (SELECT COUNT(*) FROM videoteca_videos WHERE categoria_id = ?) AS cantidad`,
      [id, id]
    );
    if (Number(cantidad) > 0) {
      return res.status(409).json({ mensaje: 'La categoría tiene material. Movelo a otra o borralo antes.' });
    }
    const [resultado] = await pool.execute('DELETE FROM biblioteca_categorias WHERE id = ?', [id]);
    if (resultado.affectedRows === 0) return res.status(404).json({ mensaje: 'No encontramos esa categoría' });
    return res.json({ mensaje: 'Categoría borrada' });
  } catch (error) {
    return responderError(res, error, 'DELETE /api/biblioteca/categorias/:id');
  }
};

module.exports = {
  TAMANO_MAXIMO,
  extraerIdYoutube,
  obtenerBiblioteca,
  verArchivoLibro,
  verPortadaLibro,
  cambiarPortadaLibro,
  quitarPortadaLibro,
  subirLibro,
  editarLibro,
  borrarLibro,
  agregarVideo,
  editarVideo,
  borrarVideo,
  crearCategoria,
  renombrarCategoria,
  borrarCategoria
};
