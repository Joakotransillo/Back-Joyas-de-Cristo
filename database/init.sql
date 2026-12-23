-- Recrea el esquema completo. No ejecutar sobre una base con datos que se quieran conservar.
SET FOREIGN_KEY_CHECKS = 0;
DROP TABLE IF EXISTS especialidades_parches, clases_completadas, movimientos_caja, planillas_medicas_paginas, planillas_medicas, fotos_perfil, eventos, avisos, asistencia, videoteca_videos, biblioteca_libros, biblioteca_categorias, preguntas_especialidad, especialidades_usuario,
  progreso_lectura_biblica, progreso_cuadernillo, requisitos, categorias_cuadernillo, cuadernillos,
  solicitudes_registro, recuperaciones_contrasena, sesiones, usuarios, especialidades, categorias_especialidad, clases, unidades;
SET FOREIGN_KEY_CHECKS = 1;

CREATE TABLE unidades (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    logo_url VARCHAR(255),
    UNIQUE KEY uq_unidades_nombre (nombre)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE clases (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(50) NOT NULL,
    color_insignia VARCHAR(20),
    UNIQUE KEY uq_clases_nombre (nombre)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE cuadernillos (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    clase_id INT NOT NULL,
    tipo ENUM('REGULAR', 'AVANZADA') NOT NULL,
    UNIQUE KEY uq_cuadernillos_clase_tipo (clase_id, tipo),
    CONSTRAINT fk_cuadernillos_clase
      FOREIGN KEY (clase_id) REFERENCES clases(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE categorias_cuadernillo (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    cuadernillo_id INT NOT NULL,
    nombre VARCHAR(150) NOT NULL,
    orden INT NOT NULL,
    UNIQUE KEY uq_categorias_cuadernillo_nombre (cuadernillo_id, nombre),
    UNIQUE KEY uq_categorias_cuadernillo_orden (cuadernillo_id, orden),
    CONSTRAINT fk_categorias_cuadernillo
      FOREIGN KEY (cuadernillo_id) REFERENCES cuadernillos(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Categorías de especialidades del manual: la sigla es la del código (EN001) y el color, el característico.
CREATE TABLE categorias_especialidad (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    sigla VARCHAR(4) NOT NULL,
    nombre VARCHAR(80) NOT NULL,
    color CHAR(7) NOT NULL,
    orden INT NOT NULL,
    UNIQUE KEY uq_categorias_especialidad_sigla (sigla),
    UNIQUE KEY uq_categorias_especialidad_nombre (nombre)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- nivel, anio, institucion y nota son los datos que figuran en la ficha del manual.
CREATE TABLE especialidades (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(100) NOT NULL,
    codigo VARCHAR(20) NULL,
    categoria_id INT NOT NULL,
    nivel TINYINT NULL,
    anio SMALLINT NULL,
    institucion VARCHAR(120) NULL,
    nota TEXT NULL,
    insignia_url VARCHAR(255),
    UNIQUE KEY uq_especialidades_nombre_categoria (nombre, categoria_id),
    UNIQUE KEY uq_especialidades_codigo (codigo),
    CONSTRAINT fk_especialidades_categoria
      FOREIGN KEY (categoria_id) REFERENCES categorias_especialidad(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Parches que sube la dirección. Mientras haya uno, especialidades.insignia_url apunta a la API;
-- insignia_original guarda la foto del manual para volver a ella si se quita el subido.
-- La fila queda con imagen NULL al quitarlo, así la versión nunca se repite y el navegador no muestra uno viejo.
CREATE TABLE especialidades_parches (
    especialidad_id INT NOT NULL PRIMARY KEY,
    imagen MEDIUMBLOB NULL,
    tipo VARCHAR(30) NULL,
    version INT NOT NULL DEFAULT 1,
    insignia_original VARCHAR(255) NULL,
    CONSTRAINT fk_especialidades_parches
      FOREIGN KEY (especialidad_id) REFERENCES especialidades(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- El desarrollo es material para consejeros: la API solo lo envía a CONSEJERO y DIRECTOR.
CREATE TABLE preguntas_especialidad (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    especialidad_id INT NOT NULL,
    numero INT NOT NULL,
    pregunta TEXT NOT NULL,
    desarrollo TEXT NULL,
    UNIQUE KEY uq_preguntas_especialidad_numero (especialidad_id, numero),
    CONSTRAINT fk_preguntas_especialidad
      FOREIGN KEY (especialidad_id) REFERENCES especialidades(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE usuarios (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    nombre_completo VARCHAR(150) NOT NULL,
    email VARCHAR(150) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    fecha_nacimiento DATE,
    rol VARCHAR(30) NOT NULL,
    -- Permisos de secretario y de tesorero: cada uno para un solo consejero a la vez (ver migrations/014_secretario.sql).
    es_secretario TINYINT(1) NOT NULL DEFAULT 0,
    es_tesorero TINYINT(1) NOT NULL DEFAULT 0,
    unidad_id INT,
    clase_actual_id INT,
    estado VARCHAR(20) NOT NULL DEFAULT 'ACTIVO',
    UNIQUE KEY uq_usuarios_email (email),
    CONSTRAINT fk_usuarios_unidad
      FOREIGN KEY (unidad_id) REFERENCES unidades(id) ON DELETE SET NULL,
    CONSTRAINT fk_usuarios_clase
      FOREIGN KEY (clase_actual_id) REFERENCES clases(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE sesiones (
    jti CHAR(36) NOT NULL PRIMARY KEY,
    usuario_id INT NOT NULL,
    expira_en DATETIME(3) NOT NULL,
    revocada_en DATETIME(3),
    creada_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY idx_sesiones_usuario_id (usuario_id),
    CONSTRAINT fk_sesiones_usuario
      FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Enlaces para recuperar la contraseña por mail (ver migrations/015_recuperar_contrasena.sql).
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

-- Foto de perfil (ver migrations/007_fotos_perfil.sql).
CREATE TABLE fotos_perfil (
    usuario_id INT NOT NULL PRIMARY KEY,
    contenido MEDIUMBLOB NOT NULL,
    tipo VARCHAR(20) NOT NULL,
    actualizada_en TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    CONSTRAINT fk_fotos_perfil_usuario
      FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Planilla médica escaneada de cada conquistador (ver migrations/011_planillas_medicas.sql).
CREATE TABLE planillas_medicas (
    usuario_id INT NOT NULL PRIMARY KEY,
    fecha DATE NOT NULL,
    subida_por INT NULL,
    actualizada_en TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    CONSTRAINT fk_planillas_medicas_usuario
      FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
    CONSTRAINT fk_planillas_medicas_subida_por
      FOREIGN KEY (subida_por) REFERENCES usuarios(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE planillas_medicas_paginas (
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

-- Tesorería del club: ingresos y gastos; el saldo es la suma (ver migrations/012_tesoreria.sql).
CREATE TABLE movimientos_caja (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    tipo ENUM('INGRESO', 'EGRESO') NOT NULL,
    monto DECIMAL(12, 2) NOT NULL,
    concepto VARCHAR(160) NOT NULL,
    categoria VARCHAR(40) NULL,
    fecha DATE NOT NULL,
    cargado_por INT NULL,
    creado_en TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    actualizado_en TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    KEY idx_movimientos_caja_fecha (fecha, id),
    CONSTRAINT chk_movimientos_caja_monto CHECK (monto > 0),
    CONSTRAINT fk_movimientos_caja_cargado_por
      FOREIGN KEY (cargado_por) REFERENCES usuarios(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE solicitudes_registro (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    nombre_completo VARCHAR(150) NOT NULL,
    email VARCHAR(150) NOT NULL,
    fecha_nacimiento DATE,
    clase_sugerida_id INT,
    unidad_sugerida_id INT,
    estado VARCHAR(20) NOT NULL DEFAULT 'PENDIENTE',
    fecha_solicitud TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_solicitudes_registro_email (email),
    CONSTRAINT fk_solicitudes_clase
      FOREIGN KEY (clase_sugerida_id) REFERENCES clases(id),
    CONSTRAINT fk_solicitudes_unidad
      FOREIGN KEY (unidad_sugerida_id) REFERENCES unidades(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE requisitos (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    categoria_id INT NOT NULL,
    numero_item INT NOT NULL,
    descripcion TEXT NOT NULL,
    UNIQUE KEY uq_requisitos_categoria_numero (categoria_id, numero_item),
    CONSTRAINT fk_requisitos_categoria
      FOREIGN KEY (categoria_id) REFERENCES categorias_cuadernillo(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE progreso_cuadernillo (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT NOT NULL,
    requisito_id INT NOT NULL,
    fecha_firma TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    evaluador_id INT,
    UNIQUE KEY uq_progreso_usuario_requisito (usuario_id, requisito_id),
    CONSTRAINT fk_progreso_usuario
      FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
    CONSTRAINT fk_progreso_requisito
      FOREIGN KEY (requisito_id) REFERENCES requisitos(id) ON DELETE CASCADE,
    CONSTRAINT fk_progreso_evaluador
      FOREIGN KEY (evaluador_id) REFERENCES usuarios(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE progreso_lectura_biblica (
    usuario_id INT NOT NULL,
    requisito_id INT NOT NULL,
    referencia VARCHAR(120) NOT NULL,
    fecha_completado TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (usuario_id, requisito_id, referencia),
    CONSTRAINT fk_lectura_biblica_usuario
      FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
    CONSTRAINT fk_lectura_biblica_requisito
      FOREIGN KEY (requisito_id) REFERENCES requisitos(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE especialidades_usuario (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT,
    especialidad_id INT,
    fecha_completado DATE NOT NULL DEFAULT (CURRENT_DATE),
    evaluador_id INT,
    UNIQUE KEY uq_especialidades_usuario (usuario_id, especialidad_id),
    CONSTRAINT fk_especialidades_usuario_usuario
      FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
    CONSTRAINT fk_especialidades_usuario_especialidad
      FOREIGN KEY (especialidad_id) REFERENCES especialidades(id) ON DELETE CASCADE,
    CONSTRAINT fk_especialidades_usuario_evaluador
      FOREIGN KEY (evaluador_id) REFERENCES usuarios(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Biblioteca (libros en PDF) y videoteca (videos de YouTube). Las categorías iniciales van en seed.sql.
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
    portada MEDIUMBLOB NULL,
    portada_tipo VARCHAR(30) NULL,
    portada_version INT NOT NULL DEFAULT 0,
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

CREATE TABLE asistencia (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT,
    fecha DATE NOT NULL,
    presente BOOLEAN NOT NULL DEFAULT FALSE,
    biblia BOOLEAN NOT NULL DEFAULT FALSE,
    panuelo BOOLEAN NOT NULL DEFAULT FALSE,
    cuota BOOLEAN NOT NULL DEFAULT FALSE,
    registrado_por INT,
    registrado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_asistencia_usuario_fecha (usuario_id, fecha),
    KEY idx_asistencia_fecha (fecha),
    CONSTRAINT fk_asistencia_usuario
      FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE CASCADE,
    CONSTRAINT fk_asistencia_registrado_por
      FOREIGN KEY (registrado_por) REFERENCES usuarios(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE avisos (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    titulo VARCHAR(150) NOT NULL,
    contenido TEXT NOT NULL,
    fecha_publicacion TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    unidad_id INT,
    clase_id INT,
    autor_id INT,
    CONSTRAINT fk_avisos_unidad
      FOREIGN KEY (unidad_id) REFERENCES unidades(id) ON DELETE CASCADE,
    CONSTRAINT fk_avisos_clase
      FOREIGN KEY (clase_id) REFERENCES clases(id) ON DELETE CASCADE,
    CONSTRAINT fk_avisos_autor
      FOREIGN KEY (autor_id) REFERENCES usuarios(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE eventos (
    id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
    titulo VARCHAR(150) NOT NULL,
    descripcion TEXT,
    fecha_inicio DATETIME NOT NULL,
    fecha_fin DATETIME,
    lugar VARCHAR(180),
    unidad_id INT,
    -- Solo personal: lo ven consejeros y dirección, pero no aparece en el inicio de los chicos.
    solo_personal TINYINT(1) NOT NULL DEFAULT 0,
    estado ENUM('BORRADOR', 'PUBLICADO', 'CANCELADO') NOT NULL DEFAULT 'PUBLICADO',
    autor_id INT,
    creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    actualizado_en TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
    KEY idx_eventos_estado_fecha (estado, fecha_inicio),
    KEY idx_eventos_unidad_fecha (unidad_id, fecha_inicio),
    CONSTRAINT fk_eventos_unidad
      FOREIGN KEY (unidad_id) REFERENCES unidades(id) ON DELETE CASCADE,
    CONSTRAINT fk_eventos_autor
      FOREIGN KEY (autor_id) REFERENCES usuarios(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
