-- Datos de la ficha del manual que faltaban: institución de origen y nota (aclaraciones antes de los requisitos).
-- Después de esta migración, ejecutá database/especialidades.sql para cargar las especialidades del manual.
ALTER TABLE especialidades
  ADD COLUMN institucion VARCHAR(120) NULL AFTER anio,
  ADD COLUMN nota TEXT NULL AFTER institucion;
