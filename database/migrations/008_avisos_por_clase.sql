-- Los avisos del consejero son para los chicos de su clase (la de su cuadernillo), no para una unidad.
-- unidad_id queda para avisos de unidad que se puedan sumar más adelante.
ALTER TABLE avisos
  ADD COLUMN clase_id INT NULL AFTER unidad_id,
  ADD CONSTRAINT fk_avisos_clase
    FOREIGN KEY (clase_id) REFERENCES clases(id) ON DELETE CASCADE;

-- El consejero de prueba guía la clase Amigo.
UPDATE usuarios
SET clase_actual_id = (SELECT id FROM (SELECT id FROM clases WHERE nombre = 'Amigo' LIMIT 1) AS amigo)
WHERE email = 'consejero.prueba@joyasdecristo.com' AND clase_actual_id IS NULL;
