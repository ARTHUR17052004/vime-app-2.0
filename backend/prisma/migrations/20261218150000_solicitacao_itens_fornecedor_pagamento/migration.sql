-- AlterTable
ALTER TABLE "Solicitacao" ADD COLUMN     "condicaoPagamento" TEXT,
ADD COLUMN     "fornecedor" TEXT,
ADD COLUMN     "itens" JSONB,
ADD COLUMN     "valorDesconto" DOUBLE PRECISION;
