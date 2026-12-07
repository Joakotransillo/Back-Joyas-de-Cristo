-- Tesorería del club: cada ingreso o gasto es un movimiento; el saldo es la suma.
-- Solo la dirección la ve y la maneja (lo controla la API).
CREATE TABLE IF NOT EXISTS movimientos_caja (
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
