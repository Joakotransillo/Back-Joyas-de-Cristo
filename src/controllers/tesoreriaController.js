const pool = require('../config/db');

// Tesorería del club: cada ingreso o gasto es un movimiento y el saldo es la suma.
// La carga el tesorero (un consejero con ese permiso). La dirección la ve siempre, y la carga
// solo mientras no haya tesorero. Los montos viajan como número con hasta dos decimales.

const TIPOS = new Set(['INGRESO', 'EGRESO']);
const MONTO_MAXIMO = 9999999999.99;
const CONCEPTO_MAXIMO = 160;
const CATEGORIA_MAXIMA = 40;
const CAMPOS = ['tipo', 'monto', 'concepto', 'categoria', 'fecha'];

const crearError = (status, mensaje) => Object.assign(new Error(mensaje), { status });

const parsearId = (valor) => {
  const id = Number(valor);
  return /^\d+$/.test(String(valor)) && Number.isSafeInteger(id) && id > 0 ? id : null;
};

const aTexto = (fecha) => {
  if (!fecha) return null;
  if (typeof fecha === 'string') return fecha.slice(0, 10);
  const y = fecha.getFullYear();
  const m = String(fecha.getMonth() + 1).padStart(2, '0');
  const d = String(fecha.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

// Los DECIMAL llegan como texto; se suman en centavos para no arrastrar errores de coma flotante.
const aCentavos = (valor) => Math.round(Number(valor) * 100);
const dePesos = (centavos) => centavos / 100;

/** Monto positivo con hasta dos decimales, como número o texto ("1500", "1500.5"). Devuelve centavos o null. */
const leerMonto = (valor) => {
  let texto;
  if (typeof valor === 'number') {
    if (!Number.isFinite(valor)) return null;
    texto = String(valor);
  } else if (typeof valor === 'string') {
    texto = valor.trim();
  } else {
    return null;
  }
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(texto)) return null;
  const centavos = aCentavos(texto);
  if (centavos <= 0 || centavos > MONTO_MAXIMO * 100) return null;
  return centavos;
};

/** Fecha YYYY-MM-DD real, desde el 2000 y no más allá de mañana (por la diferencia horaria). */
const leerFecha = (valor) => {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return null;
  const fecha = new Date(valor + 'T12:00:00Z');
  if (Number.isNaN(fecha.getTime()) || fecha.toISOString().slice(0, 10) !== valor) return null;
  if (valor < '2000-01-01' || fecha.getTime() > Date.now() + 36 * 60 * 60 * 1000) return null;
  return valor;
};

const limpiarTexto = (valor) => (typeof valor === 'string' ? valor.replace(/\s+/g, ' ').trim() : null);

/**
 * Valida el cuerpo de un alta (todos los campos) o de una edición (los que vengan).
 * Devuelve los valores listos para guardar, con el monto en pesos con dos decimales.
 */
const leerMovimiento = (body, { parcial }) => {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw crearError(400, 'Enviá los datos del movimiento');
  const extra = Object.keys(body).find((campo) => !CAMPOS.includes(campo));
  if (extra) throw crearError(400, `El campo ${extra} no corresponde`);

  const datos = {};
  if (!parcial || body.tipo !== undefined) {
    if (!TIPOS.has(body.tipo)) throw crearError(400, 'El tipo tiene que ser INGRESO o EGRESO');
    datos.tipo = body.tipo;
  }
  if (!parcial || body.monto !== undefined) {
    const centavos = leerMonto(body.monto);
    if (centavos === null) throw crearError(400, 'El monto tiene que ser mayor a cero, con hasta dos decimales');
    datos.monto = (centavos / 100).toFixed(2);
  }
  if (!parcial || body.concepto !== undefined) {
    const concepto = limpiarTexto(body.concepto);
    if (!concepto) throw crearError(400, 'Escribí el concepto del movimiento');
    if (concepto.length > CONCEPTO_MAXIMO) throw crearError(400, `El concepto puede tener hasta ${CONCEPTO_MAXIMO} caracteres`);
    datos.concepto = concepto;
  }
  if (body.categoria !== undefined) {
    if (body.categoria !== null && typeof body.categoria !== 'string') throw crearError(400, 'La categoría tiene que ser texto');
    const categoria = limpiarTexto(body.categoria) || null;
    if (categoria && categoria.length > CATEGORIA_MAXIMA) throw crearError(400, `La categoría puede tener hasta ${CATEGORIA_MAXIMA} caracteres`);
    datos.categoria = categoria;
  } else if (!parcial) {
    datos.categoria = null;
  }
  if (!parcial || body.fecha !== undefined) {
    const fecha = leerFecha(body.fecha);
    if (!fecha) throw crearError(400, 'La fecha no es válida (no puede ser futura)');
    datos.fecha = fecha;
  }
  if (parcial && Object.keys(datos).length === 0) throw crearError(400, 'No hay cambios para guardar');
  return datos;
};

const SELECT_MOVIMIENTO = `
  SELECT m.id, m.tipo, m.monto, m.concepto, m.categoria, m.fecha, m.creado_en, m.actualizado_en,
    quien.nombre_completo AS cargado_por_nombre
  FROM movimientos_caja AS m
  LEFT JOIN usuarios AS quien ON quien.id = m.cargado_por`;

const formatear = (fila) => ({
  id: fila.id,
  tipo: fila.tipo,
  monto: dePesos(aCentavos(fila.monto)),
  concepto: fila.concepto,
  categoria: fila.categoria,
  fecha: aTexto(fila.fecha),
  cargado_por_nombre: fila.cargado_por_nombre,
  creado_en: fila.creado_en,
  actualizado_en: fila.actualizado_en
});

/** El tesorero activo, o null si no hay. */
const tesoreroActual = async () => {
  const [filas] = await pool.execute(
    "SELECT id, nombre_completo FROM usuarios WHERE es_tesorero = 1 AND rol = 'CONSEJERO' AND estado = 'ACTIVO' LIMIT 1"
  );
  return filas[0] || null;
};

/** Ver la tesorería: la dirección y el tesorero. Va después de requireAuth. */
const requireVerTesoreria = (req, res, next) => {
  if (req.auth?.rol === 'DIRECTOR' || req.auth?.esTesorero) return next();
  return res.status(403).json({ mensaje: 'Solo la dirección y el tesorero pueden ver la tesorería' });
};

/** Cargar, corregir o borrar: el tesorero; la dirección solo mientras no haya tesorero. */
const puedeCargar = async (auth) => {
  if (auth?.esTesorero) return true;
  if (auth?.rol !== 'DIRECTOR') return false;
  return (await tesoreroActual()) === null;
};

const requireCargarTesoreria = async (req, res, next) => {
  try {
    if (await puedeCargar(req.auth)) return next();
    return res.status(403).json({
      mensaje: req.auth?.rol === 'DIRECTOR'
        ? 'Los movimientos los carga el tesorero. Vos podés verlos.'
        : 'Solo el tesorero puede cargar movimientos'
    });
  } catch (error) {
    console.error('Error al validar el permiso de tesorería:', error);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

const responderError = (res, error, ruta) => {
  if (error.status) return res.status(error.status).json({ mensaje: error.message });
  console.error(`Error en ${ruta}:`, error);
  return res.status(500).json({ mensaje: 'Error interno del servidor' });
};

/**
 * GET /api/director/tesoreria?mes=YYYY-MM
 * Saldo total, los meses con movimientos (con sus totales), las categorías usadas y los movimientos
 * (del mes pedido o todos), del más nuevo al más viejo, cada uno con el saldo que quedó después.
 */
const obtenerTesoreria = async (req, res) => {
  const mes = req.query.mes;
  if (mes !== undefined && (typeof mes !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(mes))) {
    return res.status(400).json({ mensaje: 'El mes tiene que tener la forma AAAA-MM' });
  }

  try {
    const [filas] = await pool.execute(`${SELECT_MOVIMIENTO} ORDER BY m.fecha, m.id`);

    // Saldo acumulado en orden cronológico; los totales por mes, de paso.
    let saldo = 0;
    const meses = new Map();
    const categorias = new Map();
    const movimientos = filas.map((fila) => {
      const movimiento = formatear(fila);
      const centavos = aCentavos(fila.monto) * (movimiento.tipo === 'INGRESO' ? 1 : -1);
      saldo += centavos;
      const clave = movimiento.fecha.slice(0, 7);
      const totales = meses.get(clave) || { mes: clave, ingresos: 0, egresos: 0 };
      if (centavos > 0) totales.ingresos += centavos;
      else totales.egresos -= centavos;
      meses.set(clave, totales);
      if (movimiento.categoria) {
        const nombre = movimiento.categoria.toLocaleLowerCase('es');
        if (!categorias.has(nombre)) categorias.set(nombre, movimiento.categoria);
      }
      return { ...movimiento, saldo_despues: dePesos(saldo) };
    });

    const listaMeses = [...meses.values()]
      .sort((a, b) => b.mes.localeCompare(a.mes))
      .map((item) => ({ mes: item.mes, ingresos: dePesos(item.ingresos), egresos: dePesos(item.egresos) }));
    const delPeriodo = mes ? movimientos.filter((item) => item.fecha.startsWith(mes)) : movimientos;
    const totalesPeriodo = delPeriodo.reduce(
      (acumulado, item) => {
        acumulado[item.tipo === 'INGRESO' ? 'ingresos' : 'egresos'] += aCentavos(item.monto);
        return acumulado;
      },
      { ingresos: 0, egresos: 0 }
    );

    const tesorero = await tesoreroActual();
    res.set('Cache-Control', 'no-store');
    return res.json({
      saldo: dePesos(saldo),
      tesorero,
      puede_cargar: Boolean(req.auth?.esTesorero) || (req.auth?.rol === 'DIRECTOR' && tesorero === null),
      periodo: { mes: mes || null, ingresos: dePesos(totalesPeriodo.ingresos), egresos: dePesos(totalesPeriodo.egresos) },
      meses: listaMeses,
      categorias: [...categorias.values()].sort((a, b) => a.localeCompare(b, 'es')),
      movimientos: delPeriodo.reverse()
    });
  } catch (error) {
    return responderError(res, error, 'GET /api/director/tesoreria');
  }
};

/** POST /api/director/tesoreria/movimientos — { tipo, monto, concepto, categoria?, fecha } */
const crearMovimiento = async (req, res) => {
  try {
    const datos = leerMovimiento(req.body, { parcial: false });
    const [resultado] = await pool.execute(
      `INSERT INTO movimientos_caja (tipo, monto, concepto, categoria, fecha, cargado_por)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [datos.tipo, datos.monto, datos.concepto, datos.categoria, datos.fecha, req.auth.userId]
    );
    const [filas] = await pool.execute(`${SELECT_MOVIMIENTO} WHERE m.id = ?`, [resultado.insertId]);
    return res.status(201).json({ mensaje: 'Movimiento cargado', movimiento: formatear(filas[0]) });
  } catch (error) {
    return responderError(res, error, 'POST /api/director/tesoreria/movimientos');
  }
};

/** PATCH /api/director/tesoreria/movimientos/:id — cualquiera de los campos del alta. */
const editarMovimiento = async (req, res) => {
  const id = parsearId(req.params.id);
  if (!id) return res.status(400).json({ mensaje: 'El identificador del movimiento no es válido' });

  try {
    const datos = leerMovimiento(req.body, { parcial: true });
    const campos = Object.keys(datos);
    const [resultado] = await pool.execute(
      `UPDATE movimientos_caja SET ${campos.map((campo) => `${campo} = ?`).join(', ')} WHERE id = ?`,
      [...campos.map((campo) => datos[campo]), id]
    );
    if (resultado.affectedRows === 0) throw crearError(404, 'No encontramos ese movimiento');
    const [filas] = await pool.execute(`${SELECT_MOVIMIENTO} WHERE m.id = ?`, [id]);
    return res.json({ mensaje: 'Movimiento actualizado', movimiento: formatear(filas[0]) });
  } catch (error) {
    return responderError(res, error, 'PATCH /api/director/tesoreria/movimientos/:id');
  }
};

/** DELETE /api/director/tesoreria/movimientos/:id */
const borrarMovimiento = async (req, res) => {
  const id = parsearId(req.params.id);
  if (!id) return res.status(400).json({ mensaje: 'El identificador del movimiento no es válido' });

  try {
    const [resultado] = await pool.execute('DELETE FROM movimientos_caja WHERE id = ?', [id]);
    if (resultado.affectedRows === 0) return res.status(404).json({ mensaje: 'No encontramos ese movimiento' });
    return res.json({ mensaje: 'Movimiento borrado' });
  } catch (error) {
    return responderError(res, error, 'DELETE /api/director/tesoreria/movimientos/:id');
  }
};

module.exports = {
  obtenerTesoreria,
  crearMovimiento,
  editarMovimiento,
  borrarMovimiento,
  requireVerTesoreria,
  requireCargarTesoreria
};
