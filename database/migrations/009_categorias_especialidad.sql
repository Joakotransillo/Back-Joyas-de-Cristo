-- Categorías de especialidades como en el manual: sigla (la del código, EN001), nombre, color característico y orden.
-- Cada especialidad pasa a apuntar a su categoría, y se suman el nivel de destreza y el año de la ficha del manual.
CREATE TABLE IF NOT EXISTS categorias_especialidad (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    sigla VARCHAR(4) NOT NULL,
    nombre VARCHAR(80) NOT NULL,
    color CHAR(7) NOT NULL,
    orden INT NOT NULL,
    UNIQUE KEY uq_categorias_especialidad_sigla (sigla),
    UNIQUE KEY uq_categorias_especialidad_nombre (nombre)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO categorias_especialidad (sigla, nombre, color, orden) VALUES
('AD', 'ADRA', '#1F3F7A', 1),
('HM', 'Artes y Habilidades Manuales', '#2C78AD', 2),
('AA', 'Actividades Agrícolas', '#7A4E2A', 3),
('AM', 'Actividades Misioneras y Comunitarias', '#2A5BD7', 4),
('AP', 'Actividades Profesionales', '#B23A35', 5),
('AR', 'Actividades Recreativas', '#2E7D46', 6),
('CS', 'Ciencia y Salud', '#6B46A8', 7),
('EN', 'Estudio de la Naturaleza', '#5E6670', 8),
('HD', 'Habilidades Domésticas', '#E0B11E', 9);

ALTER TABLE especialidades
  ADD COLUMN categoria_id INT NULL AFTER codigo,
  ADD COLUMN nivel TINYINT NULL AFTER categoria_id,
  ADD COLUMN anio SMALLINT NULL AFTER nivel;

-- Las categorías de prueba que había pasan a la del manual que corresponde.
UPDATE especialidades AS e
JOIN categorias_especialidad AS c
  ON c.sigla = CASE e.categoria
    WHEN 'Actividades al Aire Libre' THEN 'AR'
    WHEN 'Habilidades Prácticas' THEN 'AR'
    WHEN 'Salud y Ciencia' THEN 'CS'
    ELSE NULL
  END
  OR c.nombre = e.categoria
SET e.categoria_id = c.id
WHERE e.categoria_id IS NULL;

-- Si alguna especialidad quedó sin categoría, este paso falla a propósito: hay que asignársela a mano y volver a correrlo.
ALTER TABLE especialidades
  DROP INDEX uq_especialidades_nombre_categoria,
  DROP COLUMN categoria,
  MODIFY categoria_id INT NOT NULL,
  ADD UNIQUE KEY uq_especialidades_nombre_categoria (nombre, categoria_id),
  ADD CONSTRAINT fk_especialidades_categoria
    FOREIGN KEY (categoria_id) REFERENCES categorias_especialidad(id);
