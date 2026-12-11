-- Clases que completó cada persona del club (la investidura), con el año.
-- Las marca la dirección: sirve para los chicos y para los adultos que las hicieron hace años.
CREATE TABLE clases_completadas (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT NOT NULL,
    clase_id INT NOT NULL,
    anio SMALLINT NOT NULL,
    registrado_por INT,
    registrado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_clases_completadas (usuario_id, clase_id),
    CONSTRAINT fk_clases_completadas_usuario
      FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
    CONSTRAINT fk_clases_completadas_clase
      FOREIGN KEY (clase_id) REFERENCES clases(id) ON DELETE CASCADE,
    CONSTRAINT fk_clases_completadas_registrado_por
      FOREIGN KEY (registrado_por) REFERENCES usuarios(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
