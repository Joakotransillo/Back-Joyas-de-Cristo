const pool = require('../config/db');

// Lo que comparten los editores de la dirección (cuadernillos y especialidades).

/** Error con el estado HTTP y el mensaje que ve la persona. */
class ErrorEditor extends Error {
  constructor(status, mensaje) {
    super(mensaje);
    this.status = status;
  }
}

const idValido = (valor) => {
  const id = Number(valor);
  return Number.isInteger(id) && id > 0 ? id : null;
};

const textoLimpio = (valor) => (typeof valor === 'string' ? valor.trim().replace(/\s+\n/g, '\n') : '');

const direccionValida = (valor) => (valor === 'arriba' || valor === 'abajo' ? valor : null);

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

module.exports = { ErrorEditor, idValido, textoLimpio, direccionValida, enTransaccion };
