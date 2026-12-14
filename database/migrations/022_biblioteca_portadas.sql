SET NAMES utf8mb4;

-- Portada de cada libro: una imagen chica (la arma el front con la primera página del PDF o la elige quien carga).
-- portada_version cambia cada vez que se cambia la portada, para que el navegador no muestre una vieja.
ALTER TABLE biblioteca_libros
  ADD COLUMN portada MEDIUMBLOB NULL AFTER tamano,
  ADD COLUMN portada_tipo VARCHAR(30) NULL AFTER portada,
  ADD COLUMN portada_version INT NOT NULL DEFAULT 0 AFTER portada_tipo;
