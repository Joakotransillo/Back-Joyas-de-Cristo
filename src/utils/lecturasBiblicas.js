function referenciasDeLibro(nombre, contenido) {
  let capituloActual = null;
  const referencias = [];

  for (const parte of contenido.split(';')) {
    const coincidencia = parte.trim().replace(/[.]$/, '').match(/^(\d+)(?::\s*(.+))?$/);
    if (!coincidencia) continue;

    capituloActual = coincidencia[1];
    if (!coincidencia[2]) {
      referencias.push(`${nombre} ${capituloActual}`);
      continue;
    }

    const pasajes = coincidencia[2].split(/\s+y\s+|,\s*/i);
    for (const pasaje of pasajes) {
      const referencia = pasaje.trim();
      if (/^\d+(?:-\d+)?$/.test(referencia)) {
        referencias.push(`${nombre} ${capituloActual}:${referencia}`);
      }
    }
  }

  return referencias;
}

// "Lectura bíblica: Génesis 1; 2; 4:1-16. Éxodo 1; 3." → ['Génesis 1', 'Génesis 2', 'Génesis 4:1-16', 'Éxodo 1', 'Éxodo 3']
// Cada libro va separado por un punto; sirve para cualquier libro (también "1 Samuel" o "2 Samuel").
function extraerReferenciasBiblicas(descripcion = '') {
  const coincidencia = String(descripcion).match(/lectura\s+b[ií]blica\s*:\s*([\s\S]+)$/iu);
  if (!coincidencia) return [];

  const referencias = [];
  const tramos = coincidencia[1].trim().split(/\.\s+(?=(?:[1-3]\s+)?\p{Lu})/u);
  for (const tramo of tramos) {
    const libro = tramo.trim().match(/^((?:[1-3]\s+)?\p{L}+)\s+(\d[\s\S]*)$/u);
    if (libro) referencias.push(...referenciasDeLibro(libro[1], libro[2]));
  }
  return [...new Set(referencias)];
}

module.exports = { extraerReferenciasBiblicas };
