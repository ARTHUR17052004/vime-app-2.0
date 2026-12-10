-- CreateTable
CREATE TABLE "FeedbackInquilino" (
    "id" TEXT NOT NULL,
    "kitnetId" TEXT NOT NULL,
    "locadorId" TEXT,
    "categoria" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "nomeInformado" TEXT,
    "contatoInformado" TEXT,
    "status" TEXT NOT NULL DEFAULT 'NOVO',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeedbackInquilino_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FeedbackInquilino_kitnetId_idx" ON "FeedbackInquilino"("kitnetId");

-- CreateIndex
CREATE INDEX "FeedbackInquilino_locadorId_idx" ON "FeedbackInquilino"("locadorId");

-- AddForeignKey
ALTER TABLE "FeedbackInquilino" ADD CONSTRAINT "FeedbackInquilino_kitnetId_fkey" FOREIGN KEY ("kitnetId") REFERENCES "Kitnet"("id") ON DELETE CASCADE ON UPDATE CASCADE;
