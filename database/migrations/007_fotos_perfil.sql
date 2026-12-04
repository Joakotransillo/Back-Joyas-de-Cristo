-- Foto de perfil de cada integrante. Va en una tabla aparte para que las consultas de
-- usuarios no carguen la imagen. Se guarda en la base (y no en disco) para que no se
-- pierda al redesplegar en servicios con disco temporal.
-- El front achica la foto a 320x320 antes de subirla, así que pesa unos pocos KB.
CREATE TABLE IF NOT EXISTS fotos_perfil (
    usuario_id INT NOT NULL PRIMARY KEY,
    contenido MEDIUMBLOB NOT NULL,
    tipo VARCHAR(20) NOT NULL,
    actualizada_en TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    CONSTRAINT fk_fotos_perfil_usuario
      FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
