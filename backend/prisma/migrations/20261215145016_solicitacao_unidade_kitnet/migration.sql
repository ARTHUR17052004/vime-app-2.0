-- AlterTable
ALTER TABLE "Solicitacao" ADD COLUMN     "kitnetId" TEXT,
ADD COLUMN     "unidadeId" TEXT;

-- CreateIndex
CREATE INDEX "Solicitacao_unidadeId_idx" ON "Solicitacao"("unidadeId");

-- CreateIndex
CREATE INDEX "Solicitacao_kitnetId_idx" ON "Solicitacao"("kitnetId");

-- AddForeignKey
ALTER TABLE "Solicitacao" ADD CONSTRAINT "Solicitacao_unidadeId_fkey" FOREIGN KEY ("unidadeId") REFERENCES "Unidade"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Solicitacao" ADD CONSTRAINT "Solicitacao_kitnetId_fkey" FOREIGN KEY ("kitnetId") REFERENCES "Kitnet"("id") ON DELETE CASCADE ON UPDATE CASCADE;
