SET NAMES utf8mb4;

-- Parches que sube la dirección. Mientras haya uno, especialidades.insignia_url apunta a la API;
-- insignia_original guarda la foto del manual para volver a ella si se quita el subido.
-- La fila queda con imagen NULL al quitarlo, así la versión nunca se repite y el navegador no muestra uno viejo.
CREATE TABLE IF NOT EXISTS especialidades_parches (
    especialidad_id INT NOT NULL PRIMARY KEY,
    imagen MEDIUMBLOB NULL,
    tipo VARCHAR(30) NULL,
    version INT NOT NULL DEFAULT 1,
    insignia_original VARCHAR(255) NULL,
    CONSTRAINT fk_especialidades_parches
      FOREIGN KEY (especialidad_id) REFERENCES especialidades(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
