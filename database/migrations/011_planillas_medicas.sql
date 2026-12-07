-- Planilla médica de cada conquistador: la fotocopia escaneada (PDF o fotos), una fila por página.
-- Son datos de salud de menores: solo la dirección los ve y los carga (lo controla la API).
-- Se guardan en la base (y no en disco) para que no se pierdan al redesplegar.
CREATE TABLE IF NOT EXISTS planillas_medicas (
    usuario_id INT NOT NULL PRIMARY KEY,
    fecha DATE NOT NULL,
    subida_por INT NULL,
    actualizada_en TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    CONSTRAINT fk_planillas_medicas_usuario
      FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
    CONSTRAINT fk_planillas_medicas_subida_por
      FOREIGN KEY (subida_por) REFERENCES usuarios(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS planillas_medicas_paginas (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT NOT NULL,
    contenido MEDIUMBLOB NOT NULL,
    tipo VARCHAR(30) NOT NULL,
    tamano INT NOT NULL,
    creada_en TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_planillas_medicas_paginas_usuario (usuario_id, id),
    CONSTRAINT fk_planillas_medicas_paginas_planilla
      FOREIGN KEY (usuario_id) REFERENCES planillas_medicas(usuario_id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
