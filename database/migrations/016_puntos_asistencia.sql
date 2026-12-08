-- La planilla del sábado pasa a marcar Presente, Biblia, Cuota, Pañuelo y Tarea, que suman puntos
-- para el ranking del año: presente vale 1 y cada una de las otras, 0,5 (solo si vino).
-- Uniforme pasa a ser Pañuelo (se conservan las marcas ya cargadas) y Puntualidad deja de usarse.
ALTER TABLE asistencia
  CHANGE COLUMN uniforme panuelo BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN tarea BOOLEAN NOT NULL DEFAULT FALSE AFTER cuota,
  DROP COLUMN puntualidad,
  ADD KEY idx_asistencia_fecha (fecha);
