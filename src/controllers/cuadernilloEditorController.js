const pool = require('../config/db');
const { extraerReferenciasBiblicas } = require('../utils/lecturasBiblicas');

// Editor de los cuadernillos de clase: solo la dirección. Cada cambio devuelve el cuadernillo
// completo, así la pantalla queda igual a lo que está guardado.

const LARGO_SECCION = 150;
const LARGO_REQUISITO = 2000;

const idValido = (valor) => {
  const id = Number(valor);
  return Number.isInteger(id) && id > 0 ? id : null;
};

const textoLimpio = (valor) => (typeof valor === 'string' ? valor.trim().replace(/\s+\n/g, '\n') : '');

const direccionValida = (valor) => (valor === 'arriba' || valor === 'abajo' ? valor : null);

/** Respuesta de error con el formato de siempre. */
class ErrorEditor extends Error {
  constructor(status, mensaje) {
    super(mensaje);
    this.status = status;
  }
}

const responderError = (res, error, contexto) => {
  if (error instanceof ErrorEditor) return res.status(error.status).json({ mensaje: error.message });
  if (error?.code === 'ER_DUP_ENTRY') return res.status(409).json({ mensaje: 'Ya hay una sección con ese nombre en este cuadernillo' });
  console.error(`Error al ${contexto}:`, error);
  return res.status(500).json({ mensaje: 'Error interno del servidor' });
};

/** Corre fn dentro de una transacción y libera la conexión pase lo que pase. */
const enTransaccion = async (fn) => {
  const conexion = await pool.getConnection();
  try {
    await conexion.beginTransaction();
    const resultado = await fn(conexion);
    await conexion.commit();
    return resultado;
  } catch (error) {
    await conexion.rollback().catch(() => {});
    throw error;
  } finally {
    conexion.release();
  }
};

/** Cuadernillo completo para el editor, con cuántos chicos firmaron cada requisito. */
const armarCuadernillo = async (cuadernilloId, db = pool) => {
  const [cabecera] = await db.execute(
    `SELECT cuadernillo.id, cuadernillo.tipo, clase.id AS clase_id, clase.nombre AS clase_nombre, clase.color_insignia
     FROM cuadernillos AS cuadernillo
     JOIN clases AS clase ON clase.id = cuadernillo.clase_id
     WHERE cuadernillo.id = ?`,
    [cuadernilloId]
  );
  if (cabecera.length === 0) throw new ErrorEditor(404, 'No encontramos ese cuadernillo');

  const [filas] = await db.execute(
    `SELECT seccion.id AS seccion_id, seccion.nombre, seccion.orden,
            requisito.id AS requisito_id, requisito.numero_item, requisito.descripcion,
            (SELECT COUNT(*) FROM progreso_cuadernillo AS progreso WHERE progreso.requisito_id = requisito.id) AS firmas
     FROM categorias_cuadernillo AS seccion
     LEFT JOIN requisitos AS requisito ON requisito.categoria_id = seccion.id
     WHERE seccion.cuadernillo_id = ?
     ORDER BY seccion.orden, requisito.numero_item`,
    [cuadernilloId]
  );

  const secciones = [];
  const porId = new Map();
  for (const fila of filas) {
    if (!porId.has(fila.seccion_id)) {
      const seccion = { id: fila.seccion_id, nombre: fila.nombre, orden: fila.orden, requisitos: [] };
      porId.set(fila.seccion_id, seccion);
      secciones.push(seccion);
    }
    if (fila.requisito_id === null) continue;
    porId.get(fila.seccion_id).requisitos.push({
      id: fila.requisito_id,
      numero_item: fila.numero_item,
      descripcion: fila.descripcion,
      firmas: Number(fila.firmas),
      referencias_lectura: extraerReferenciasBiblicas(fila.descripcion)
    });
  }

  const { id, tipo, clase_id: claseId, clase_nombre: claseNombre, color_insignia: color } = cabecera[0];
  return { cuadernillo: { id, tipo, clase: { id: claseId, nombre: claseNombre, color_insignia: color }, secciones } };
};

/** Bloquea la sección (y su cuadernillo) para que dos cambios a la vez no choquen. */
const seccionBloqueada = async (conexion, seccionId) => {
  const [filas] = await conexion.execute(
    'SELECT id, cuadernillo_id, orden FROM categorias_cuadernillo WHERE id = ? FOR UPDATE',
    [seccionId]
  );
  if (filas.length === 0) throw new ErrorEditor(404, 'No encontramos esa sección');
  return filas[0];
};

const requisitoBloqueado = async (conexion, requisitoId) => {
  const [filas] = await conexion.execute(
    `SELECT requisito.id, requisito.categoria_id, requisito.numero_item, seccion.cuadernillo_id
     FROM requisitos AS requisito
     JOIN categorias_cuadernillo AS seccion ON seccion.id = requisito.categoria_id
     WHERE requisito.id = ?
     FOR UPDATE`,
    [requisitoId]
  );
  if (filas.length === 0) throw new ErrorEditor(404, 'No encontramos ese requisito');
  return filas[0];
};

const validarNombreSeccion = (valor) => {
  const nombre = textoLimpio(valor).replace(/\s+/g, ' ');
  if (!nombre) throw new ErrorEditor(400, 'Escribí el nombre de la sección');
  if (nombre.length > LARGO_SECCION) throw new ErrorEditor(400, `El nombre puede tener hasta ${LARGO_SECCION} caracteres`);
  return nombre;
};

const validarDescripcion = (valor) => {
  const descripcion = textoLimpio(valor);
  if (!descripcion) throw new ErrorEditor(400, 'Escribí el requisito');
  if (descripcion.length > LARGO_REQUISITO) throw new ErrorEditor(400, `El requisito puede tener hasta ${LARGO_REQUISITO} caracteres`);
  return descripcion;
};

// GET /api/director/cuadernillos
const listarCuadernillos = async (req, res) => {
  try {
    const [filas] = await pool.execute(
      `SELECT clase.id AS clase_id, clase.nombre AS clase_nombre, clase.color_insignia,
              cuadernillo.id, cuadernillo.tipo,
              (SELECT COUNT(*) FROM categorias_cuadernillo AS seccion WHERE seccion.cuadernillo_id = cuadernillo.id) AS secciones,
              (SELECT COUNT(*) FROM requisitos AS requisito
                 JOIN categorias_cuadernillo AS seccion ON seccion.id = requisito.categoria_id
                WHERE seccion.cuadernillo_id = cuadernillo.id) AS requisitos
       FROM clases AS clase
       LEFT JOIN cuadernillos AS cuadernillo ON cuadernillo.clase_id = clase.id
       ORDER BY clase.id, CASE cuadernillo.tipo WHEN 'REGULAR' THEN 1 ELSE 2 END`
    );
    const clases = [];
    const porId = new Map();
    for (const fila of filas) {
      if (!porId.has(fila.clase_id)) {
        const clase = { id: fila.clase_id, nombre: fila.clase_nombre, color_insignia: fila.color_insignia, cuadernillos: [] };
        porId.set(fila.clase_id, clase);
        clases.push(clase);
      }
      if (fila.id === null) continue;
      porId.get(fila.clase_id).cuadernillos.push({
        id: fila.id,
        tipo: fila.tipo,
        secciones: Number(fila.secciones),
        requisitos: Number(fila.requisitos)
      });
    }
    return res.json({ clases });
  } catch (error) {
    return responderError(res, error, 'listar los cuadernillos');
  }
};

// GET /api/director/cuadernillos/:id
const obtenerCuadernilloParaEditar = async (req, res) => {
  const id = idValido(req.params.id);
  if (!id) return res.status(400).json({ mensaje: 'Cuadernillo inválido' });
  try {
    return res.json(await armarCuadernillo(id));
  } catch (error) {
    return responderError(res, error, 'ver el cuadernillo');
  }
};

// POST /api/director/cuadernillos/:id/secciones  { nombre }
const crearSeccion = async (req, res) => {
  const cuadernilloId = idValido(req.params.id);
  if (!cuadernilloId) return res.status(400).json({ mensaje: 'Cuadernillo inválido' });
  try {
    const nombre = validarNombreSeccion(req.body?.nombre);
    await enTransaccion(async (conexion) => {
      const [cuadernillo] = await conexion.execute('SELECT id FROM cuadernillos WHERE id = ? FOR UPDATE', [cuadernilloId]);
      if (cuadernillo.length === 0) throw new ErrorEditor(404, 'No encontramos ese cuadernillo');
      await conexion.execute(
        `INSERT INTO categorias_cuadernillo (cuadernillo_id, nombre, orden)
         SELECT ?, ?, COALESCE(MAX(orden), 0) + 1 FROM categorias_cuadernillo WHERE cuadernillo_id = ?`,
        [cuadernilloId, nombre, cuadernilloId]
      );
    });
    return res.status(201).json(await armarCuadernillo(cuadernilloId));
  } catch (error) {
    return responderError(res, error, 'crear una sección');
  }
};

// PATCH /api/director/cuadernillos/secciones/:id  { nombre }
const renombrarSeccion = async (req, res) => {
  const seccionId = idValido(req.params.id);
  if (!seccionId) return res.status(400).json({ mensaje: 'Sección inválida' });
  try {
    const nombre = validarNombreSeccion(req.body?.nombre);
    const seccion = await enTransaccion(async (conexion) => {
      const actual = await seccionBloqueada(conexion, seccionId);
      await conexion.execute('UPDATE categorias_cuadernillo SET nombre = ? WHERE id = ?', [nombre, seccionId]);
      return actual;
    });
    return res.json(await armarCuadernillo(seccion.cuadernillo_id));
  } catch (error) {
    return responderError(res, error, 'renombrar una sección');
  }
};

// DELETE /api/director/cuadernillos/secciones/:id  (borra también sus requisitos y sus firmas)
const borrarSeccion = async (req, res) => {
  const seccionId = idValido(req.params.id);
  if (!seccionId) return res.status(400).json({ mensaje: 'Sección inválida' });
  try {
    const seccion = await enTransaccion(async (conexion) => {
      const actual = await seccionBloqueada(conexion, seccionId);
      await conexion.execute('DELETE FROM categorias_cuadernillo WHERE id = ?', [seccionId]);
      // Las que venían después suben un lugar (en orden, para no chocar con el índice único).
      await conexion.execute(
        'UPDATE categorias_cuadernillo SET orden = orden - 1 WHERE cuadernillo_id = ? AND orden > ? ORDER BY orden',
        [actual.cuadernillo_id, actual.orden]
      );
      return actual;
    });
    return res.json(await armarCuadernillo(seccion.cuadernillo_id));
  } catch (error) {
    return responderError(res, error, 'borrar una sección');
  }
};

// POST /api/director/cuadernillos/secciones/:id/mover  { direccion: 'arriba' | 'abajo' }
const moverSeccion = async (req, res) => {
  const seccionId = idValido(req.params.id);
  const direccion = direccionValida(req.body?.direccion);
  if (!seccionId || !direccion) return res.status(400).json({ mensaje: 'Indicá la sección y si va arriba o abajo' });
  try {
    const seccion = await enTransaccion(async (conexion) => {
      const actual = await seccionBloqueada(conexion, seccionId);
      const [vecinas] = await conexion.execute(
        `SELECT id, orden FROM categorias_cuadernillo
         WHERE cuadernillo_id = ? AND orden ${direccion === 'arriba' ? '<' : '>'} ?
         ORDER BY orden ${direccion === 'arriba' ? 'DESC' : 'ASC'} LIMIT 1 FOR UPDATE`,
        [actual.cuadernillo_id, actual.orden]
      );
      if (vecinas.length === 0) return actual;
      const vecina = vecinas[0];
      // Intercambio en tres pasos por el índice único (cuadernillo, orden).
      await conexion.execute('UPDATE categorias_cuadernillo SET orden = ? WHERE id = ?', [-actual.orden, actual.id]);
      await conexion.execute('UPDATE categorias_cuadernillo SET orden = ? WHERE id = ?', [actual.orden, vecina.id]);
      await conexion.execute('UPDATE categorias_cuadernillo SET orden = ? WHERE id = ?', [vecina.orden, actual.id]);
      return actual;
    });
    return res.json(await armarCuadernillo(seccion.cuadernillo_id));
  } catch (error) {
    return responderError(res, error, 'mover una sección');
  }
};

// POST /api/director/cuadernillos/secciones/:id/requisitos  { descripcion }
const crearRequisito = async (req, res) => {
  const seccionId = idValido(req.params.id);
  if (!seccionId) return res.status(400).json({ mensaje: 'Sección inválida' });
  try {
    const descripcion = validarDescripcion(req.body?.descripcion);
    const seccion = await enTransaccion(async (conexion) => {
      const actual = await seccionBloqueada(conexion, seccionId);
      await conexion.execute(
        `INSERT INTO requisitos (categoria_id, numero_item, descripcion)
         SELECT ?, COALESCE(MAX(numero_item), 0) + 1, ? FROM requisitos WHERE categoria_id = ?`,
        [seccionId, descripcion, seccionId]
      );
      return actual;
    });
    return res.status(201).json(await armarCuadernillo(seccion.cuadernillo_id));
  } catch (error) {
    return responderError(res, error, 'agregar un requisito');
  }
};

// PATCH /api/director/cuadernillos/requisitos/:id  { descripcion }
const editarRequisito = async (req, res) => {
  const requisitoId = idValido(req.params.id);
  if (!requisitoId) return res.status(400).json({ mensaje: 'Requisito inválido' });
  try {
    const descripcion = validarDescripcion(req.body?.descripcion);
    const requisito = await enTransaccion(async (conexion) => {
      const actual = await requisitoBloqueado(conexion, requisitoId);
      await conexion.execute('UPDATE requisitos SET descripcion = ? WHERE id = ?', [descripcion, requisitoId]);
      return actual;
    });
    return res.json(await armarCuadernillo(requisito.cuadernillo_id));
  } catch (error) {
    return responderError(res, error, 'editar un requisito');
  }
};

// DELETE /api/director/cuadernillos/requisitos/:id  (los chicos que lo tenían firmado pierden esa firma)
const borrarRequisito = async (req, res) => {
  const requisitoId = idValido(req.params.id);
  if (!requisitoId) return res.status(400).json({ mensaje: 'Requisito inválido' });
  try {
    const requisito = await enTransaccion(async (conexion) => {
      const actual = await requisitoBloqueado(conexion, requisitoId);
      await conexion.execute('DELETE FROM requisitos WHERE id = ?', [requisitoId]);
      await conexion.execute(
        'UPDATE requisitos SET numero_item = numero_item - 1 WHERE categoria_id = ? AND numero_item > ? ORDER BY numero_item',
        [actual.categoria_id, actual.numero_item]
      );
      return actual;
    });
    return res.json(await armarCuadernillo(requisito.cuadernillo_id));
  } catch (error) {
    return responderError(res, error, 'borrar un requisito');
  }
};

// POST /api/director/cuadernillos/requisitos/:id/mover  { direccion: 'arriba' | 'abajo' }
const moverRequisito = async (req, res) => {
  const requisitoId = idValido(req.params.id);
  const direccion = direccionValida(req.body?.direccion);
  if (!requisitoId || !direccion) return res.status(400).json({ mensaje: 'Indicá el requisito y si va arriba o abajo' });
  try {
    const requisito = await enTransaccion(async (conexion) => {
      const actual = await requisitoBloqueado(conexion, requisitoId);
      const [vecinos] = await conexion.execute(
        `SELECT id, numero_item FROM requisitos
         WHERE categoria_id = ? AND numero_item ${direccion === 'arriba' ? '<' : '>'} ?
         ORDER BY numero_item ${direccion === 'arriba' ? 'DESC' : 'ASC'} LIMIT 1 FOR UPDATE`,
        [actual.categoria_id, actual.numero_item]
      );
      if (vecinos.length === 0) return actual;
      const vecino = vecinos[0];
      await conexion.execute('UPDATE requisitos SET numero_item = ? WHERE id = ?', [-actual.numero_item, actual.id]);
      await conexion.execute('UPDATE requisitos SET numero_item = ? WHERE id = ?', [actual.numero_item, vecino.id]);
      await conexion.execute('UPDATE requisitos SET numero_item = ? WHERE id = ?', [vecino.numero_item, actual.id]);
      return actual;
    });
    return res.json(await armarCuadernillo(requisito.cuadernillo_id));
  } catch (error) {
    return responderError(res, error, 'mover un requisito');
  }
};

module.exports = {
  listarCuadernillos,
  obtenerCuadernilloParaEditar,
  crearSeccion,
  renombrarSeccion,
  borrarSeccion,
  moverSeccion,
  crearRequisito,
  editarRequisito,
  borrarRequisito,
  moverRequisito
};
