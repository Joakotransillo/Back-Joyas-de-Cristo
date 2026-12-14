SET NAMES utf8mb4;

-- Biblioteca (libros en PDF) y videoteca (videos de YouTube) del club.
-- Las cargan la dirección y el secretario; las ve cualquier persona del club con cuenta.
-- Reemplaza a recursos_biblioteca, que nunca se usó (no tenía rutas ni datos).
DROP TABLE IF EXISTS recursos_biblioteca;

CREATE TABLE biblioteca_categorias (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    seccion ENUM('LIBROS', 'VIDEOS') NOT NULL,
    nombre VARCHAR(60) NOT NULL,
    orden INT NOT NULL DEFAULT 0,
    UNIQUE KEY uq_biblioteca_categorias (seccion, nombre)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- El PDF va en la base, como las planillas médicas (hasta 15 MB cada uno).
CREATE TABLE biblioteca_libros (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    categoria_id INT NOT NULL,
    titulo VARCHAR(150) NOT NULL,
    descripcion VARCHAR(500) NULL,
    archivo MEDIUMBLOB NOT NULL,
    tamano INT NOT NULL,
    subido_por INT NULL,
    creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_biblioteca_libros_categoria (categoria_id),
    CONSTRAINT fk_biblioteca_libros_categoria
      FOREIGN KEY (categoria_id) REFERENCES biblioteca_categorias(id),
    CONSTRAINT fk_biblioteca_libros_subido_por
      FOREIGN KEY (subido_por) REFERENCES usuarios(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Del video se guarda solo el identificador de YouTube (11 caracteres).
CREATE TABLE videoteca_videos (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    categoria_id INT NOT NULL,
    titulo VARCHAR(150) NOT NULL,
    descripcion VARCHAR(500) NULL,
    youtube_id CHAR(11) NOT NULL,
    subido_por INT NULL,
    creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_videoteca_videos_categoria (categoria_id),
    CONSTRAINT fk_videoteca_videos_categoria
      FOREIGN KEY (categoria_id) REFERENCES biblioteca_categorias(id),
    CONSTRAINT fk_videoteca_videos_subido_por
      FOREIGN KEY (subido_por) REFERENCES usuarios(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO biblioteca_categorias (seccion, nombre, orden) VALUES
  ('LIBROS', 'Curso de lectura', 1),
  ('LIBROS', 'Manuales', 2),
  ('LIBROS', 'Cuadernillos de clase', 3),
  ('LIBROS', 'Especialidades', 4),
  ('VIDEOS', 'Técnicas al aire libre', 1),
  ('VIDEOS', 'Himnos y orden cerrado', 2),
  ('VIDEOS', 'Biblia e historias', 3),
  ('VIDEOS', 'Recuerdos del club', 4);
