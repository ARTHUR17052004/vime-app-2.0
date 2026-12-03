-- Preço por kWh excedente passa a ser por Residência (cada VIME tem o
-- seu, solar ou não), não mais um valor único pro sistema todo.
-- Pedido do usuário em 03/12/2026. IF NOT EXISTS de propósito (mesmo
-- motivo da migração de 02/12: aplicado direto em produção na hora).
ALTER TABLE "Unidade" ADD COLUMN IF NOT EXISTS "precoKwhExcedente" DOUBLE PRECISION;
