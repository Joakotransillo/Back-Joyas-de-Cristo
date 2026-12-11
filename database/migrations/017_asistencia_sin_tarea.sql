-- La tarea deja de marcarse en la planilla del sábado: no siempre se manda,
-- y los puntos quedarían desparejos entre clases. Quedan Presente, Biblia, Cuota y Pañuelo.
ALTER TABLE asistencia DROP COLUMN tarea;
