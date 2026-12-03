-- Página de configuração do Serasa (como Clicksign/WhatsApp/Contas) --
-- provedor/parceiro usado + link do portal + observações, ainda sem
-- contrato/API real.
ALTER TABLE "Configuracao" ADD COLUMN "serasaProvedor" TEXT;
ALTER TABLE "Configuracao" ADD COLUMN "serasaPortalUrl" TEXT;
ALTER TABLE "Configuracao" ADD COLUMN "serasaObservacoes" TEXT;

-- Histórico de negativação -- quanto o provedor/parceiro cobrou pelo
-- SERVIÇO de negativar (separado do valor da dívida do inquilino).
ALTER TABLE "Receita" ADD COLUMN "taxaServicoSerasa" DOUBLE PRECISION;
