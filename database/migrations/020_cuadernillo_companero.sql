-- Cuadernillo de Compañero (regular y avanzado), tomado de la tarjeta de clase actual.
-- Mismo contenido que database/seed.sql: se puede volver a correr sin duplicar (INSERT IGNORE).
SET NAMES utf8mb4;

INSERT IGNORE INTO categorias_cuadernillo (cuadernillo_id, nombre, orden)
SELECT cuadernillo.id, 'Compañero de Excursionismo', 1
FROM cuadernillos AS cuadernillo
JOIN clases AS clase ON clase.id = cuadernillo.clase_id
WHERE clase.nombre = 'Compañero' AND cuadernillo.tipo = 'AVANZADA';

-- Requisitos del cuadernillo regular de Compañero (tarjeta de clase actual).
INSERT IGNORE INTO requisitos (categoria_id, numero_item, descripcion)
SELECT categoria.id, requisito.numero_item, requisito.descripcion
FROM (
  SELECT 'I. Generales' AS categoria, 1 AS numero_item, 'Tener como mínimo once años de edad.' AS descripcion
  UNION ALL SELECT 'I. Generales', 2, 'Ser miembro activo del Club de Conquistadores.'
  UNION ALL SELECT 'I. Generales', 3, 'Ilustrar de forma creativa el Voto de los Conquistadores.'
  UNION ALL SELECT 'I. Generales', 4, 'Leer el libro del Curso de Lectura del año y escribir un párrafo sobre lo que más le llamó la atención o consideró importante.'
  UNION ALL SELECT 'I. Generales', 5, 'Leer el libro El Camino a Cristo.'
  UNION ALL SELECT 'I. Generales', 6, 'Participar activamente de la Clase Bíblica de su Club.'

  UNION ALL SELECT 'II. Descubrimiento Espiritual', 1, 'Memorizar y demostrar su conocimiento en: a) los 10 Mandamientos, la Ley de Dios dada a Moisés; b) los 27 libros del Nuevo Testamento y demostrar habilidad para encontrar cualquiera de ellos.'
  UNION ALL SELECT 'II. Descubrimiento Espiritual', 2, 'Leer y explicar los versículos Isaías 41:9-10, Hebreos 13:5, Proverbios 22:6, 1 Juan 1:9 y Salmo 8.'
  UNION ALL SELECT 'II. Descubrimiento Espiritual', 3, 'Lectura bíblica: Levítico 11. Números 9:15-23; 11; 12; 13; 14:1-38; 16; 17; 20:1-13 y 22-29; 21:4-9; 22; 23; 24:1-10. Deuteronomio 1:1-17; 4:1-8; 32:1-43; 33; 34. Josué 1; 2; 3; 4; 5:10; 6; 7; 9; 24:1-15 y 29. Jueces 6; 7; 13:1-18; 14; 15; 16. Rut 1; 2; 3; 4. 1 Samuel 1; 2; 3; 4; 5; 6; 8; 9; 10; 11:12-15; 12; 13; 15; 16; 17; 18:1-19; 20; 21:1-7; 22; 24; 25; 26; 31. 2 Samuel 1; 5; 6; 7; 9; 11; 12:1-25; 15; 18.'
  UNION ALL SELECT 'II. Descubrimiento Espiritual', 4, 'En consulta con su consejero, escoger uno de estos temas: a) una parábola de Jesús; b) un milagro de Jesús; c) el Sermón del Monte; d) un sermón sobre la Segunda Venida de Cristo. Para demostrar su conocimiento sobre el tema escogido, elegir una de estas formas: a) intercambiar ideas con su consejero; b) una actividad que integre a todo el grupo; c) una redacción.'

  UNION ALL SELECT 'III. Sirviendo a los Demás', 1, 'Planear y dedicar por lo menos dos horas a servir a su comunidad, demostrando compañerismo a alguien de manera práctica.'
  UNION ALL SELECT 'III. Sirviendo a los Demás', 2, 'Participar de un proyecto que beneficie a su comunidad o iglesia.'

  UNION ALL SELECT 'IV. Desarrollo de la Amistad', 1, 'Conversar con su consejero o unidad sobre cómo respetar a las personas de diferente cultura, raza y sexo.'

  UNION ALL SELECT 'V. Salud y Aptitud Física', 1, 'Memorizar y explicar 1 Corintios 9:24-27.'
  UNION ALL SELECT 'V. Salud y Aptitud Física', 2, 'Conversar con su líder sobre la aptitud física y los ejercicios físicos regulares que tienen relación con una vida saludable.'
  UNION ALL SELECT 'V. Salud y Aptitud Física', 3, 'Aprender sobre los perjuicios que el cigarrillo causa en la salud y escribir un compromiso de no fumar.'
  UNION ALL SELECT 'V. Salud y Aptitud Física', 4, 'Completar una de estas especialidades: Natación - Principiante II o Campamento II.'

  UNION ALL SELECT 'VI. Organización y Liderazgo', 1, 'Dirigir o ayudar en una meditación creativa para su unidad o club.'
  UNION ALL SELECT 'VI. Organización y Liderazgo', 2, 'Ayudar en la planificación de una excursión o campamento con su unidad o club, incluyendo pernoctar por lo menos una noche.'

  UNION ALL SELECT 'VII. Estudio de la Naturaleza', 1, 'Participar de juegos en la naturaleza o de una caminata ecológica durante una hora.'
  UNION ALL SELECT 'VII. Estudio de la Naturaleza', 2, 'Completar una de estas especialidades: Anfibios, Aves, Aves domésticas, Ganadería, Reptiles, Moluscos, Árboles o Arbustos.'
  UNION ALL SELECT 'VII. Estudio de la Naturaleza', 3, 'Recapitular el estudio de la Creación y hacer un diario durante siete días, registrando sus observaciones de lo que fue creado en cada día correspondiente.'

  UNION ALL SELECT 'VIII. Arte de Acampar', 1, 'Descubrir los puntos cardinales sin ayuda de una brújula y dibujar la Rosa de los Vientos.'
  UNION ALL SELECT 'VIII. Arte de Acampar', 2, 'Participar de un campamento de fin de semana y hacer un informe destacando lo que más le impresionó positivamente.'
  UNION ALL SELECT 'VIII. Arte de Acampar', 3, 'Aprender o recapitular estos nudos: Ocho, Fugitivo, Doble cote, Camionero, Derecho o Llano, Ballestrinque, Vuelta de escota, As de guía y Simple o Cote.'

  UNION ALL SELECT 'IX. Estilo de Vida', 1, 'Completar una especialidad, no realizada anteriormente, en el área de Artes y habilidades manuales.'
) AS requisito
JOIN clases AS clase ON clase.nombre = 'Compañero'
JOIN cuadernillos AS cuadernillo
  ON cuadernillo.clase_id = clase.id AND cuadernillo.tipo = 'REGULAR'
JOIN categorias_cuadernillo AS categoria
  ON categoria.cuadernillo_id = cuadernillo.id
  AND categoria.nombre = requisito.categoria;

-- Requisitos de la categoría avanzada propia de la clase Compañero.
INSERT IGNORE INTO requisitos (categoria_id, numero_item, descripcion)
SELECT categoria.id, requisito.numero_item, requisito.descripcion
FROM (
  SELECT 1 AS numero_item, 'Saber la composición, el significado y el uso correcto de la Bandera Nacional.' AS descripcion
  UNION ALL SELECT 2, 'Leer la primera visión de Elena de White y asistir a una charla o presentación sobre Elena de White. Conversar sobre cómo Dios usa a los profetas para presentar Su mensaje a la iglesia (ver Primeros Escritos).'
  UNION ALL SELECT 3, 'Participar de una actividad misionera o comunitaria, involucrando a un amigo.'
  UNION ALL SELECT 4, 'Conversar con su consejero de unidad sobre cómo demostrar respeto por sus padres o responsables y hacer una lista mostrando cómo ellos lo cuidan.'
  UNION ALL SELECT 5, 'Participar de una caminata de 6 km y preparar al final un resumen de una página.'
  UNION ALL SELECT 6, 'Escoger una de estas actividades: a) asistir a un curso "Cómo dejar de fumar"; b) asistir a dos películas sobre salud; c) elaborar un afiche sobre el perjuicio de las drogas; d) ayudar a preparar material para una exposición o demostración sobre la salud; e) hacer en Internet una búsqueda sobre salud y escribir una página con los resultados.'
  UNION ALL SELECT 7, 'Identificar y describir doce aves nativas y doce árboles nativos.'
  UNION ALL SELECT 8, 'Participar de una de estas ceremonias y sugerir ideas creativas para realizarla: a) Investidura; b) Admisión; c) Día Mundial del Conquistador.'
  UNION ALL SELECT 9, 'Preparar una comida en una fogata durante un campamento del club o de la unidad.'
  UNION ALL SELECT 10, 'Preparar un cuadro con quince nudos diferentes.'
  UNION ALL SELECT 11, 'Completar la especialidad de Caminata con mochila.'
  UNION ALL SELECT 12, 'Completar una especialidad, no realizada anteriormente, en una de estas áreas: Habilidades domésticas, Ciencia y salud, Actividades misioneras y comunitarias o Actividades agrícolas.'
) AS requisito
JOIN clases AS clase ON clase.nombre = 'Compañero'
JOIN cuadernillos AS cuadernillo
  ON cuadernillo.clase_id = clase.id AND cuadernillo.tipo = 'AVANZADA'
JOIN categorias_cuadernillo AS categoria
  ON categoria.cuadernillo_id = cuadernillo.id
  AND categoria.nombre = 'Compañero de Excursionismo';
