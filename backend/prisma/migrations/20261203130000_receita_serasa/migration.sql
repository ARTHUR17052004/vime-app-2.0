-- Negativação no Serasa (botão "Enviar ao Serasa" nos 3 pontinhos do
-- Financeiro). Ainda não existe contrato/API real com a Serasa -- isso
-- só registra a decisão de negativar, com motivo e quem confirmou, no
-- mesmo formato que a integração de verdade vai usar quando o
-- contrato existir.
ALTER TABLE "Receita" ADD COLUMN "enviadaSerasaEm" TIMESTAMP(3);
ALTER TABLE "Receita" ADD COLUMN "enviadaSerasaPor" TEXT;
ALTER TABLE "Receita" ADD COLUMN "motivoSerasa" TEXT;
ALTER TABLE "Receita" ADD COLUMN "removidaSerasaEm" TIMESTAMP(3);
ALTER TABLE "Receita" ADD COLUMN "removidaSerasaPor" TEXT;
