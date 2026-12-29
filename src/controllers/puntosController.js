const pool = require('../config/db');
const { FOTO_VERSION_SQL, fotoVersion } = require('./fotoPerfilController');

// Puntos de la asistencia: presente vale 1 y cada marca (Biblia, cuota, pañuelo) vale 0,5.
// Las marcas solo se guardan si el chico vino (asistenciaController), así que no hace falta volver a chequearlo.
// La cuota es por mes: suma una sola vez por mes, aunque haya quedado marcada dos sábados.
// Se cuenta en medios puntos para no sumar decimales: presente = 2 medios, cada marca = 1.
const MARCAS = ['biblia', 'cuota', 'panuelo'];
const CUENTA = {
  biblia: 'SUM(biblia)',
  cuota: 'COUNT(DISTINCT CASE WHEN cuota THEN MONTH(fecha) END)',
  panuelo: 'SUM(panuelo)'
};
const VALORES = { presente: 1, marca: 0.5 };

const anioActual = () => new Date().getFullYear();

// Puesto con empates: dos con los mismos puntos comparten puesto y el siguiente salta (1, 1, 3).
function asignarPuestos(lista, mismoPuntaje) {
  lista.forEach((item, indice) => {
    item.puesto = indice > 0 && mismoPuntaje(lista[indice - 1], item) ? lista[indice - 1].puesto : indice + 1;
  });
  return lista;
}

/**
 * GET /api/puntos?anio=AAAA
 * Ranking del año (1 de enero al 31 de diciembre) con la asistencia de los sábados:
 * individual (conquistadores activos) y por unidad (promedio por integrante, para que no gane la más grande).
 * Dirección y consejeros ven todo; cada conquistador ve sus puntos, su puesto y el ranking de unidades.
 */
const obtenerPuntos = async (req, res) => {
  const actual = anioActual();
  const anio = req.query.anio === undefined ? actual : Number(req.query.anio);
  if (!Number.isInteger(anio) || anio < 2000 || anio > actual + 1) {
    return res.status(400).json({ mensaje: 'El año no es válido' });
  }

  try {
    const desde = `${anio}-01-01`;
    const hasta = `${anio}-12-31`;

    const [[filas], [aniosConDatos], [[{ sabados }]]] = await Promise.all([
      pool.execute(
        `SELECT
          u.id, u.nombre_completo,
          un.id AS unidad_id, un.nombre AS unidad_nombre,
          cl.nombre AS clase_nombre, cl.color_insignia,
          COALESCE(p.medios, 0) AS medios,
          COALESCE(p.presentes, 0) AS presentes,
          ${MARCAS.map((marca) => `COALESCE(p.${marca}, 0) AS ${marca}`).join(', ')},
          ${FOTO_VERSION_SQL}
        FROM usuarios AS u
        LEFT JOIN unidades AS un ON un.id = u.unidad_id
        LEFT JOIN clases AS cl ON cl.id = u.clase_actual_id
        LEFT JOIN fotos_perfil AS foto ON foto.usuario_id = u.id
        LEFT JOIN (
          SELECT usuario_id,
            2 * SUM(presente) + ${MARCAS.map((marca) => CUENTA[marca]).join(' + ')} AS medios,
            SUM(presente) AS presentes,
            ${MARCAS.map((marca) => `${CUENTA[marca]} AS ${marca}`).join(', ')}
          FROM asistencia
          WHERE fecha BETWEEN ? AND ?
          GROUP BY usuario_id
        ) AS p ON p.usuario_id = u.id
        WHERE u.rol = 'CONQUISTADOR' AND u.estado = 'ACTIVO'`,
        [desde, hasta]
      ),
      pool.execute('SELECT DISTINCT YEAR(fecha) AS anio FROM asistencia ORDER BY anio DESC'),
      pool.execute('SELECT COUNT(DISTINCT fecha) AS sabados FROM asistencia WHERE fecha BETWEEN ? AND ?', [desde, hasta])
    ]);

    const individual = filas.map((fila) => ({
      id: fila.id,
      nombre_completo: fila.nombre_completo,
      foto_version: fotoVersion(fila),
      unidad: fila.unidad_id === null ? null : { id: fila.unidad_id, nombre: fila.unidad_nombre },
      clase: fila.clase_nombre ? { nombre: fila.clase_nombre, color_insignia: fila.color_insignia } : null,
      medios: Number(fila.medios),
      puntos: Number(fila.medios) / 2,
      presentes: Number(fila.presentes),
      marcas: Object.fromEntries(MARCAS.map((marca) => [marca, Number(fila[marca])]))
    }));
    individual.sort((a, b) => b.medios - a.medios || b.presentes - a.presentes
      || a.nombre_completo.localeCompare(b.nombre_completo, 'es'));
    asignarPuestos(individual, (a, b) => a.medios === b.medios);

    // Por unidad: los chicos activos que hoy están en cada una (si alguien cambió de unidad, sus puntos van a la nueva).
    const porUnidad = new Map();
    for (const chico of individual) {
      if (!chico.unidad) continue;
      const unidad = porUnidad.get(chico.unidad.id) || { id: chico.unidad.id, nombre: chico.unidad.nombre, integrantes: 0, medios: 0 };
      unidad.integrantes += 1;
      unidad.medios += chico.medios;
      porUnidad.set(unidad.id, unidad);
    }
    const unidades = [...porUnidad.values()]
      // Se compara sin dividir (a/n > b/m  ⇔  a·m > b·n) para que los empates sean exactos.
      .sort((a, b) => b.medios * a.integrantes - a.medios * b.integrantes || a.nombre.localeCompare(b.nombre, 'es'));
    asignarPuestos(unidades, (a, b) => a.medios * b.integrantes === b.medios * a.integrantes);

    const unidadesRespuesta = unidades.map((unidad) => ({
      puesto: unidad.puesto,
      id: unidad.id,
      nombre: unidad.nombre,
      integrantes: unidad.integrantes,
      puntos: unidad.medios / 2,
      promedio: Math.round((unidad.medios / 2 / unidad.integrantes) * 100) / 100
    }));

    const limpiar = ({ medios, ...chico }) => chico;
    const anios = [...new Set([actual, anio, ...aniosConDatos.map((fila) => Number(fila.anio))])].sort((a, b) => b - a);
    const respuesta = {
      anio,
      anios,
      sabados: Number(sabados),
      valores: VALORES,
      unidades: unidadesRespuesta,
      individual: null,
      yo: null
    };

    if (req.auth.rol === 'CONQUISTADOR') {
      const mio = individual.find((chico) => chico.id === req.auth.userId);
      if (mio) {
        const miUnidad = mio.unidad ? unidadesRespuesta.find((unidad) => unidad.id === mio.unidad.id) : null;
        respuesta.yo = {
          ...limpiar(mio),
          participantes: individual.length,
          unidad: miUnidad || null
        };
      }
    } else {
      respuesta.individual = individual.map(limpiar);
    }

    return res.json(respuesta);
  } catch (error) {
    console.error('Error en GET /api/puntos:', error);
    return res.status(500).json({ mensaje: 'Error interno del servidor' });
  }
};

module.exports = { obtenerPuntos };
