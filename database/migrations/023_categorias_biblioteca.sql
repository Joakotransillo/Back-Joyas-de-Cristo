SET NAMES utf8mb4;

-- Categorías de libros que eligió la dirección: Cursos de lectura, Elena de White, Ideales y Biblia y devoción.
-- Especialidades ya tiene su propia sección en la app. La videoteca queda vacía por ahora: sus categorías
-- se crean desde la app cuando empiecen a subir videos. Los libros que ya estén cargados no se pierden:
-- Manuales pasa a llamarse Ideales, y las categorías que sobran se borran solo si están vacías.
-- Se puede volver a correr sin problema.
UPDATE IGNORE biblioteca_categorias SET nombre = 'Cursos de lectura' WHERE seccion = 'LIBROS' AND nombre = 'Curso de lectura';
UPDATE IGNORE biblioteca_categorias SET nombre = 'Ideales' WHERE seccion = 'LIBROS' AND nombre = 'Manuales';

DELETE categoria FROM biblioteca_categorias AS categoria
WHERE categoria.seccion = 'LIBROS'
  AND categoria.nombre IN ('Cuadernillos de clase', 'Especialidades')
  AND NOT EXISTS (SELECT 1 FROM biblioteca_libros AS libro WHERE libro.categoria_id = categoria.id);

DELETE categoria FROM biblioteca_categorias AS categoria
WHERE categoria.seccion = 'VIDEOS'
  AND categoria.nombre IN ('Técnicas al aire libre', 'Himnos y orden cerrado', 'Biblia e historias', 'Recuerdos del club')
  AND NOT EXISTS (SELECT 1 FROM videoteca_videos AS video WHERE video.categoria_id = categoria.id);

INSERT IGNORE INTO biblioteca_categorias (seccion, nombre, orden) VALUES
  ('LIBROS', 'Cursos de lectura', 1),
  ('LIBROS', 'Elena de White', 2),
  ('LIBROS', 'Ideales', 3),
  ('LIBROS', 'Biblia y devoción', 4);

UPDATE biblioteca_categorias SET orden = CASE nombre
    WHEN 'Cursos de lectura' THEN 1
    WHEN 'Elena de White' THEN 2
    WHEN 'Ideales' THEN 3
    WHEN 'Biblia y devoción' THEN 4
    ELSE orden + 4
  END
WHERE seccion = 'LIBROS';
