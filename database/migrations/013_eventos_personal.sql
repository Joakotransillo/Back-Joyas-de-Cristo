-- Eventos del club: los carga la dirección y los ven consejeros y dirección en el calendario.
-- Los conquistadores ven la próxima salida en su inicio, salvo los eventos marcados "solo personal".
ALTER TABLE eventos
  ADD COLUMN solo_personal TINYINT(1) NOT NULL DEFAULT 0 AFTER unidad_id,
  ADD COLUMN actualizado_en TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3) AFTER creado_en;
