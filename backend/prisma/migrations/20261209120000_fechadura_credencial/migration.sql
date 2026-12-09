-- CreateTable
CREATE TABLE "FechaduraCredencial" (
    "id" TEXT NOT NULL,
    "deviceId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "unlockSn" INTEGER NOT NULL,
    "ehAdmin" BOOLEAN NOT NULL DEFAULT false,
    "bloqueado" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FechaduraCredencial_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FechaduraCredencial_deviceId_idx" ON "FechaduraCredencial"("deviceId");

-- CreateIndex
CREATE UNIQUE INDEX "FechaduraCredencial_deviceId_tipo_userId_unlockSn_key" ON "FechaduraCredencial"("deviceId", "tipo", "userId", "unlockSn");
