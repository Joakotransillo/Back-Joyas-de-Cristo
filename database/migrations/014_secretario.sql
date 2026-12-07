-- Secretario y tesorero: dos permisos que la dirección le da a un consejero (no son roles).
-- El secretario suma planillas médicas, solicitudes de cuenta, la lista de usuarios (solo ver) y el
-- resumen del club. El tesorero carga la tesorería; la dirección la ve, y la carga solo si no hay tesorero.
-- Cada permiso lo tiene un solo consejero a la vez, y no la misma persona los dos (lo controla la API).
ALTER TABLE usuarios
  ADD COLUMN es_secretario TINYINT(1) NOT NULL DEFAULT 0 AFTER rol,
  ADD COLUMN es_tesorero TINYINT(1) NOT NULL DEFAULT 0 AFTER es_secretario;

-- Las cuentas que tenían el rol SECRETARIA pasan a consejero; la primera activa conserva el permiso.
UPDATE usuarios AS u
  JOIN (SELECT MIN(id) AS id FROM usuarios WHERE rol = 'SECRETARIA' AND estado = 'ACTIVO') AS primera
    ON primera.id = u.id
  SET u.es_secretario = 1;
UPDATE usuarios SET rol = 'CONSEJERO' WHERE rol = 'SECRETARIA';
