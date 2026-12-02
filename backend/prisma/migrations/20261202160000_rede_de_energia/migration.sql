-- Rede de Energia (disjuntor Tuya por kitnet) -- pedido do usuário em
-- 02/12/2026. IF NOT EXISTS de propósito: aplicado direto em produção
-- na hora (mesmo padrão de outras mudanças de schema deste projeto,
-- que roda num banco só, sem ambiente de dev separado), então essa
-- migração só confirma o estado quando "prisma migrate deploy" rodar
-- de novo no próximo deploy -- nunca falha por coluna já existir.
ALTER TABLE "Kitnet" ADD COLUMN IF NOT EXISTS "disjuntorDeviceId" TEXT;
ALTER TABLE "Kitnet" ADD COLUMN IF NOT EXISTS "limiteEnergiaKwh" DOUBLE PRECISION;
ALTER TABLE "Kitnet" ADD COLUMN IF NOT EXISTS "leituraBaseEnergiaKwh" DOUBLE PRECISION;
ALTER TABLE "Kitnet" ADD COLUMN IF NOT EXISTS "energiaCicloDesde" TIMESTAMP(3);

ALTER TABLE "Configuracao" ADD COLUMN IF NOT EXISTS "precoKwhExcedente" DOUBLE PRECISION DEFAULT 0;
