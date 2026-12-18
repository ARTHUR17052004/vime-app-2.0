-- AlterTable
ALTER TABLE "Despesa" ADD COLUMN     "centroCustoId" TEXT,
ADD COLUMN     "kitnetId" TEXT;

-- AlterTable
ALTER TABLE "Solicitacao" ADD COLUMN     "centroCustoId" TEXT;

-- CreateTable
CREATE TABLE "CentroCusto" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CentroCusto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Despesa_kitnetId_idx" ON "Despesa"("kitnetId");

-- CreateIndex
CREATE INDEX "Despesa_centroCustoId_idx" ON "Despesa"("centroCustoId");

-- CreateIndex
CREATE INDEX "Solicitacao_centroCustoId_idx" ON "Solicitacao"("centroCustoId");

-- AddForeignKey
ALTER TABLE "Despesa" ADD CONSTRAINT "Despesa_kitnetId_fkey" FOREIGN KEY ("kitnetId") REFERENCES "Kitnet"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Despesa" ADD CONSTRAINT "Despesa_centroCustoId_fkey" FOREIGN KEY ("centroCustoId") REFERENCES "CentroCusto"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Solicitacao" ADD CONSTRAINT "Solicitacao_centroCustoId_fkey" FOREIGN KEY ("centroCustoId") REFERENCES "CentroCusto"("id") ON DELETE SET NULL ON UPDATE CASCADE;
