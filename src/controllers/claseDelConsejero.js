// El consejero guía una clase (la de su cuadernillo): trabaja con los chicos de esa clase,
// sea cual sea su unidad. La clase que guía se guarda en usuarios.clase_actual_id.

const crearError = (status, mensaje) => Object.assign(new Error(mensaje), { status });

/**
 * Clase que guía el consejero autenticado: { id, nombre, color_insignia }.
 * Lanza 404 si el consejero no existe o no está activo, y 409 si todavía no tiene clase.
 */
const claseDelConsejero = async (conexion, consejeroId, { bloquear = false } = {}) => {
  const [filas] = await conexion.execute(
    `SELECT consejero.clase_actual_id AS clase_id, clase.nombre, clase.color_insignia
     FROM usuarios AS consejero
     LEFT JOIN clases AS clase ON clase.id = consejero.clase_actual_id
     WHERE consejero.id = ? AND consejero.rol = 'CONSEJERO' AND consejero.estado = 'ACTIVO'
     ${bloquear ? 'FOR UPDATE' : ''}`,
    [consejeroId]
  );

  if (filas.length === 0) throw crearError(404, 'No se encontró el consejero autenticado');
  if (filas[0].clase_id === null || !filas[0].nombre) {
    throw crearError(409, 'Todavía no tenés una clase a cargo. Pedile a la dirección que te asigne una.');
  }
  return { id: filas[0].clase_id, nombre: filas[0].nombre, color_insignia: filas[0].color_insignia };
};

module.exports = { claseDelConsejero };
