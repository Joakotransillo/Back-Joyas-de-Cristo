-- Recuperar la contraseña por mail: cada pedido guarda el hash de un enlace de un solo uso que vence en 1 hora.
-- El enlace en sí nunca se guarda: si alguien lee la base, no puede usarlo.
CREATE TABLE recuperaciones_contrasena (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT NOT NULL,
    token_hash CHAR(64) NOT NULL,
    expira_en DATETIME(3) NOT NULL,
    usado_en DATETIME(3) NULL,
    creado_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    UNIQUE KEY uq_recuperaciones_token (token_hash),
    KEY idx_recuperaciones_usuario (usuario_id, creado_en),
    CONSTRAINT fk_recuperaciones_usuario
      FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
