-- CreateTable
CREATE TABLE "AgendaNota" (
    "id" TEXT NOT NULL,
    "data" TIMESTAMP(3) NOT NULL,
    "texto" TEXT NOT NULL,
    "autorId" TEXT,
    "autorNome" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgendaNota_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AgendaNota_data_idx" ON "AgendaNota"("data");
