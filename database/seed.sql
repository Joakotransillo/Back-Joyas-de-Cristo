-- Datos iniciales del club: clases, cuadernillos, unidades y categorías de especialidades.
-- Va en desarrollo y en producción. Las claves únicas permiten volver a ejecutarlo sin duplicar datos.
-- Las cuentas y preguntas de prueba están aparte, en seed_pruebas.sql (solo para desarrollo).

INSERT IGNORE INTO clases (nombre, color_insignia) VALUES
('Amigo', '#1E40AF'),
('Compañero', '#DC2626'),
('Explorador', '#166534'),
('Pionero', '#6B7280'),
('Excursionista', '#7C3AED'),
('Guía', '#CA8A04');

-- Cada clase tiene un cuadernillo regular y uno avanzado.
INSERT IGNORE INTO cuadernillos (clase_id, tipo)
SELECT id, 'REGULAR' FROM clases;

INSERT IGNORE INTO cuadernillos (clase_id, tipo)
SELECT id, 'AVANZADA' FROM clases;

-- Las nueve categorías comunes pertenecen a cada cuadernillo regular.
INSERT IGNORE INTO categorias_cuadernillo (cuadernillo_id, nombre, orden)
SELECT cuadernillo.id, categoria.nombre, categoria.orden
FROM cuadernillos AS cuadernillo
CROSS JOIN (
  SELECT 1 AS orden, 'I. Generales' AS nombre
  UNION ALL SELECT 2, 'II. Descubrimiento Espiritual'
  UNION ALL SELECT 3, 'III. Sirviendo a los Demás'
  UNION ALL SELECT 4, 'IV. Desarrollo de la Amistad'
  UNION ALL SELECT 5, 'V. Salud y Aptitud Física'
  UNION ALL SELECT 6, 'VI. Organización y Liderazgo'
  UNION ALL SELECT 7, 'VII. Estudio de la Naturaleza'
  UNION ALL SELECT 8, 'VIII. Arte de Acampar'
  UNION ALL SELECT 9, 'IX. Estilo de Vida'
) AS categoria
WHERE cuadernillo.tipo = 'REGULAR';

-- Cada cuadernillo avanzado tiene una categoría propia por clase.
INSERT IGNORE INTO categorias_cuadernillo (cuadernillo_id, nombre, orden)
SELECT cuadernillo.id, 'Amigo de la Naturaleza', 1
FROM cuadernillos AS cuadernillo
JOIN clases AS clase ON clase.id = cuadernillo.clase_id
WHERE clase.nombre = 'Amigo' AND cuadernillo.tipo = 'AVANZADA';

INSERT IGNORE INTO categorias_cuadernillo (cuadernillo_id, nombre, orden)
SELECT cuadernillo.id, 'Compañero de Excursionismo', 1
FROM cuadernillos AS cuadernillo
JOIN clases AS clase ON clase.id = cuadernillo.clase_id
WHERE clase.nombre = 'Compañero' AND cuadernillo.tipo = 'AVANZADA';

-- Reubica un dato de prueba antiguo en su requisito oficial, conservando sus firmas.
UPDATE requisitos AS requisito
JOIN categorias_cuadernillo AS categoria_origen
  ON categoria_origen.id = requisito.categoria_id
 AND categoria_origen.nombre = 'II. Descubrimiento Espiritual'
JOIN cuadernillos AS cuadernillo
  ON cuadernillo.id = categoria_origen.cuadernillo_id
 AND cuadernillo.tipo = 'REGULAR'
JOIN clases AS clase
  ON clase.id = cuadernillo.clase_id
 AND clase.nombre = 'Amigo'
JOIN categorias_cuadernillo AS categoria_destino
  ON categoria_destino.cuadernillo_id = cuadernillo.id
 AND categoria_destino.nombre = 'I. Generales'
SET requisito.categoria_id = categoria_destino.id,
    requisito.numero_item = 3,
    requisito.descripcion = 'Memorizar y explicar el Voto y la Ley de los Conquistadores.'
WHERE requisito.numero_item = 1
  AND requisito.descripcion = 'Memorizar y explicar el Voto y la Ley del Conquistador.';

-- Retira únicamente los otros datos de demostración antiguos que no tienen firmas.
DELETE requisito
FROM requisitos AS requisito
JOIN categorias_cuadernillo AS categoria
  ON categoria.id = requisito.categoria_id
JOIN cuadernillos AS cuadernillo
  ON cuadernillo.id = categoria.cuadernillo_id
 AND cuadernillo.tipo = 'REGULAR'
JOIN clases AS clase
  ON clase.id = cuadernillo.clase_id
 AND clase.nombre = 'Amigo'
LEFT JOIN progreso_cuadernillo AS progreso
  ON progreso.requisito_id = requisito.id
WHERE progreso.id IS NULL
  AND (
    (categoria.nombre = 'I. Generales'
      AND requisito.numero_item = 1
      AND requisito.descripcion = 'Tener 10 años de edad como mínimo.')
    OR
    (categoria.nombre = 'III. Sirviendo a los Demás'
      AND requisito.numero_item = 1
      AND requisito.descripcion = 'Ser un buen compañero en el hogar y en la escuela.')
  );

-- Requisitos del cuadernillo regular de Amigo.
INSERT IGNORE INTO requisitos (categoria_id, numero_item, descripcion)
SELECT categoria.id, requisito.numero_item, requisito.descripcion
FROM (
  SELECT 'I. Generales' AS categoria, 1 AS numero_item, 'Tener como mínimo diez años de edad.' AS descripcion
  UNION ALL SELECT 'I. Generales', 2, 'Ser miembro activo del Club de Conquistadores.'
  UNION ALL SELECT 'I. Generales', 3, 'Memorizar y explicar el Voto y la Ley de los Conquistadores.'
  UNION ALL SELECT 'I. Generales', 4, 'Leer el libro del Curso de Lectura del año.'
  UNION ALL SELECT 'I. Generales', 5, 'Leer el libro Por la gracia de Dios.'
  UNION ALL SELECT 'I. Generales', 6, 'Participar activamente de la Clase Bíblica de su Club.'

  UNION ALL SELECT 'II. Descubrimiento Espiritual', 1, 'Memorizar y demostrar conocimiento en: a) la Creación y lo que Dios creó cada día; b) las diez plagas que cayeron sobre Egipto; c) el nombre de cada una de las doce tribus de Israel; d) los 39 libros del Antiguo Testamento y demostrar habilidad para encontrar cualquiera de ellos.'
  UNION ALL SELECT 'II. Descubrimiento Espiritual', 2, 'Leer y explicar Juan 3:16, 2 Timoteo 3:16, Efesios 6:1-3 y Salmo 1.'
  UNION ALL SELECT 'II. Descubrimiento Espiritual', 3, 'Lectura bíblica: Génesis 1; 2; 3; 4:1-16; 6:11-22; 7; 8; 9:1-19; 11:1-9; 12:1-10; 13; 14:18-24; 15; 17:1-8 y 15-22; 18:1-15 y 16-33; 19:1-29; 21:1-21; 22:1-19; 23; 24:1-46 y 48; 24:52-67; 27; 28; 29; 30:25-31; 31:2-3 y 17-18; 32; 33; 37; 39; 40; 41; 42; 43; 44; 45; 47; 50. Éxodo 1; 2; 3; 4:1-17 y 27-31; 5; 7; 8; 9; 10; 11; 12; 13:17, 22; 14; 15:22-27; 16; 17; 18; 19; 20; 24; 32; 33; 34:1-14 y 29-35; 35:4-29 y 40.'

  UNION ALL SELECT 'III. Sirviendo a los Demás', 1, 'Dedicar dos horas a ayudar a alguien de la comunidad, realizando dos de estas actividades: a) visitar a alguien que necesita amistad y orar con esa persona; b) ofrecer y llevar alimento a alguien necesitado; c) participar de un proyecto ecológico o educativo.'
  UNION ALL SELECT 'III. Sirviendo a los Demás', 2, 'Escribir una redacción sobre cómo ser un buen ciudadano en el hogar y en la escuela.'

  UNION ALL SELECT 'IV. Desarrollo de la Amistad', 1, 'Mencionar diez cualidades de un buen amigo y presentar cuatro situaciones diarias en las que practicó la Regla de Oro de Mateo 7:12.'
  UNION ALL SELECT 'IV. Desarrollo de la Amistad', 2, 'Saber cantar el Himno Nacional de su país y conocer su historia. Saber el nombre del autor de la letra y de la música.'

  UNION ALL SELECT 'V. Salud y Aptitud Física', 1, 'Completar una de estas especialidades: Natación - Principiante I, Aptitud física o Nudos y amarras.'
  UNION ALL SELECT 'V. Salud y Aptitud Física', 2, 'Utilizando la experiencia de Daniel: a) explicar los principios de temperancia que defendió o participar de una presentación o escenificación de Daniel 1; b) memorizar y explicar Daniel 1:8; c) escribir su compromiso personal de seguir un estilo de vida saludable.'
  UNION ALL SELECT 'V. Salud y Aptitud Física', 3, 'Aprender los principios de una dieta saludable y ayudar a preparar un cuadro con los grupos básicos de alimentos.'

  UNION ALL SELECT 'VI. Organización y Liderazgo', 1, 'A través de la observación, acompañar todo el proceso de planificación hasta la ejecución de una caminata de 5 km.'

  UNION ALL SELECT 'VII. Estudio de la Naturaleza', 1, 'Completar una de estas especialidades: Felinos, Perros, Mamíferos, Semillas o Aves mascotas.'
  UNION ALL SELECT 'VII. Estudio de la Naturaleza', 2, 'Aprender y demostrar una forma de purificar el agua y escribir un párrafo destacando el significado de Jesús como el agua de Vida.'
  UNION ALL SELECT 'VII. Estudio de la Naturaleza', 3, 'Aprender y armar una carpa en un lugar apropiado.'

  UNION ALL SELECT 'VIII. Arte de Acampar', 1, 'Demostrar cómo cuidar correctamente una cuerda. Hacer y explicar el uso práctico de estos nudos: Simple o Cote, Falso, Verdadero o Llano, Cirujano, As de guía, As de guía doble, Vuelta de escota, Margarita, Pescador, Ancla, Ballestrinque, Vuelta de gancho, Leñador y Grupo de calabrote.'
  UNION ALL SELECT 'VIII. Arte de Acampar', 2, 'Completar la especialidad de Campamento I.'
  UNION ALL SELECT 'VIII. Arte de Acampar', 3, 'Presentar por escrito diez reglas para una caminata y explicar qué hacer en caso de estar perdido.'
  UNION ALL SELECT 'VIII. Arte de Acampar', 4, 'Aprender las señales para seguir una pista. Preparar y seguir una pista con un mínimo de diez señales que también pueda ser seguida por otros.'

  UNION ALL SELECT 'IX. Estilo de Vida', 1, 'Completar una especialidad en el área de Artes y habilidades manuales.'
) AS requisito
JOIN clases AS clase ON clase.nombre = 'Amigo'
JOIN cuadernillos AS cuadernillo
  ON cuadernillo.clase_id = clase.id AND cuadernillo.tipo = 'REGULAR'
JOIN categorias_cuadernillo AS categoria
  ON categoria.cuadernillo_id = cuadernillo.id
  AND categoria.nombre = requisito.categoria;

-- Requisitos de la categoría avanzada propia de la clase Amigo.
INSERT IGNORE INTO requisitos (categoria_id, numero_item, descripcion)
SELECT categoria.id, requisito.numero_item, requisito.descripcion
FROM (
  SELECT 1 AS numero_item, 'Memorizar, cantar o tocar el Himno de los Conquistadores y conocer la historia del himno.' AS descripcion
  UNION ALL SELECT 2, 'En consulta con su líder, escoger uno de estos personajes del Antiguo Testamento y conversar con su grupo sobre el amor y cuidado de Dios y la liberación demostrada en la vida del personaje elegido: José, Jonás, Ester o Rut.'
  UNION ALL SELECT 3, 'Llevar por lo menos dos amigos no adventistas a la Escuela Sabática o al Club de Conquistadores.'
  UNION ALL SELECT 4, 'Conocer los principios de higiene, buenos modales en la mesa y comportamiento delante de personas de diferentes edades. Demostrar y explicar cómo estos buenos modales pueden ser útiles en las reuniones y campamentos del Club.'
  UNION ALL SELECT 5, 'Realizar la especialidad de Arte de Acampar.'
  UNION ALL SELECT 6, 'Conocer e identificar diez flores silvestres y diez insectos de su región.'
  UNION ALL SELECT 7, 'Hacer una fogata utilizando materiales naturales y mantenerla encendida.'
  UNION ALL SELECT 8, 'Usar correctamente un cuchillo, un machete o un hacha y conocer diez reglas para usarlos con seguridad.'
  UNION ALL SELECT 9, 'Escoger y completar una especialidad en una de estas áreas: Actividades misioneras y comunitarias o Actividades agrícolas.'
) AS requisito
JOIN clases AS clase ON clase.nombre = 'Amigo'
JOIN cuadernillos AS cuadernillo
  ON cuadernillo.clase_id = clase.id AND cuadernillo.tipo = 'AVANZADA'
JOIN categorias_cuadernillo AS categoria
  ON categoria.cuadernillo_id = cuadernillo.id
  AND categoria.nombre = 'Amigo de la Naturaleza';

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

INSERT IGNORE INTO unidades (nombre, logo_url) VALUES
('Amatista', NULL),
('Esmeralda', NULL),
('Calcedonia', NULL);

INSERT IGNORE INTO categorias_especialidad (sigla, nombre, color, orden) VALUES
('AD', 'ADRA', '#1F3F7A', 1),
('HM', 'Artes y Habilidades Manuales', '#2C78AD', 2),
('AA', 'Actividades Agrícolas', '#7A4E2A', 3),
('AM', 'Actividades Misioneras y Comunitarias', '#2A5BD7', 4),
('AP', 'Actividades Profesionales', '#B23A35', 5),
('AR', 'Actividades Recreativas', '#2E7D46', 6),
('CS', 'Ciencia y Salud', '#6B46A8', 7),
('EN', 'Estudio de la Naturaleza', '#5E6670', 8),
('HD', 'Habilidades Domésticas', '#E0B11E', 9),
('ME', 'Maestrías', '#2F2B3A', 10);

-- Especialidades de prueba (sin código): database/especialidades.sql las pasa a su ficha del manual.
INSERT IGNORE INTO especialidades (nombre, categoria_id, insignia_url)
SELECT e.nombre, c.id, NULL
FROM (
  SELECT 'Arte de Acampar' AS nombre, 'AR' AS sigla
  UNION ALL SELECT 'Naturaleza Silvestre', 'EN'
  UNION ALL SELECT 'Primeros Auxilios I', 'CS'
  UNION ALL SELECT 'Nudos y Amarres', 'AR'
) AS e
JOIN categorias_especialidad AS c ON c.sigla = e.sigla;

-- Categorías iniciales de la biblioteca y la videoteca (la dirección y el secretario pueden sumar más).
INSERT IGNORE INTO biblioteca_categorias (seccion, nombre, orden) VALUES
  ('LIBROS', 'Curso de lectura', 1),
  ('LIBROS', 'Manuales', 2),
  ('LIBROS', 'Cuadernillos de clase', 3),
  ('LIBROS', 'Especialidades', 4),
  ('VIDEOS', 'Técnicas al aire libre', 1),
  ('VIDEOS', 'Himnos y orden cerrado', 2),
  ('VIDEOS', 'Biblia e historias', 3),
  ('VIDEOS', 'Recuerdos del club', 4);

