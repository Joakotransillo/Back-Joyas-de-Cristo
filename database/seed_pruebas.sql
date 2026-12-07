-- SOLO PARA DESARROLLO: cuentas y preguntas de prueba. No ejecutar en producción.
-- Va después de seed.sql. En producción el primer director se crea con `npm run crear-director`.

-- Usuario director por defecto (la contraseña prevista es Admin123!).
INSERT IGNORE INTO usuarios
  (nombre_completo, email, password_hash, fecha_nacimiento, rol, unidad_id, clase_actual_id, estado)
SELECT
  'Director General',
  'director@joyasdecristo.com',
  '$2b$10$ggaRm57w0DKMZhfx5d/NBOWPxzemLH8yH8AcFU.gAdirjpcTpCf62',
  '1990-01-01',
  'DIRECTOR',
  (SELECT id FROM unidades WHERE nombre = 'Amatista' LIMIT 1),
  (SELECT id FROM clases WHERE nombre = 'Guía' LIMIT 1),
  'ACTIVO';

-- Consejero de prueba: pertenece a la unidad Amatista y guía la clase Amigo (la contraseña prevista es Consejero123!).
-- Sirve para probar el panel del consejero y la evaluación del sábado; quitarlo antes de usar el sistema con el club.
INSERT IGNORE INTO usuarios
  (nombre_completo, email, password_hash, rol, unidad_id, clase_actual_id, estado)
SELECT
  'Consejero de Prueba',
  'consejero.prueba@joyasdecristo.com',
  '$2b$10$zjE0L1SWeHi6sftIdf3GzevkAn//EG2f2DU/sNeF1Dbx0xcOuLVp.',
  'CONSEJERO',
  (SELECT id FROM unidades WHERE nombre = 'Amatista' LIMIT 1),
  (SELECT id FROM clases WHERE nombre = 'Amigo' LIMIT 1),
  'ACTIVO';

-- Preguntas de EJEMPLO para probar la pantalla de especialidades.
-- Reemplazar por el texto oficial del manual de especialidades antes de usar el sistema con el club.
INSERT IGNORE INTO preguntas_especialidad (especialidad_id, numero, pregunta, desarrollo)
SELECT e.id, p.numero, p.pregunta, p.desarrollo
FROM especialidades e
JOIN (
  SELECT 1 AS numero, '(Ejemplo) Definir los términos básicos de una cuerda: chicote, seno y firme.' AS pregunta,
         '(Ejemplo) Chicote: el extremo libre de la cuerda. Seno: la curva que se forma al doblarla. Firme: la parte que queda sin trabajar.' AS desarrollo
  UNION ALL SELECT 2, '(Ejemplo) Hacer y explicar el uso de diez nudos.', NULL
  UNION ALL SELECT 3, '(Ejemplo) Construir un objeto útil usando amarras.', NULL
) AS p
WHERE e.nombre = 'Nudos y Amarres';
