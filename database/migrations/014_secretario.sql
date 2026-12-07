-- El secretario deja de ser un rol aparte: es un consejero al que la dirección le da el permiso.
-- Con el permiso suma planillas médicas, tesorería, solicitudes de cuenta, la lista de usuarios
-- (solo ver) y el resumen del club. Lo tiene un solo consejero a la vez (lo controla la API).
ALTER TABLE usuarios
  ADD COLUMN es_secretario TINYINT(1) NOT NULL DEFAULT 0 AFTER rol;

-- Las cuentas que tenían el rol SECRETARIA pasan a consejero; la primera activa conserva el permiso.
UPDATE usuarios AS u
  JOIN (SELECT MIN(id) AS id FROM usuarios WHERE rol = 'SECRETARIA' AND estado = 'ACTIVO') AS primera
    ON primera.id = u.id
  SET u.es_secretario = 1;
UPDATE usuarios SET rol = 'CONSEJERO' WHERE rol = 'SECRETARIA';
