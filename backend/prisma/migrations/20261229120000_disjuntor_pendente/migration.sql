-- CreateTable
CREATE TABLE "DisjuntorPendente" (
    "id" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "apelido" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DisjuntorPendente_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DisjuntorPendente_deviceId_key" ON "DisjuntorPendente"("deviceId");
