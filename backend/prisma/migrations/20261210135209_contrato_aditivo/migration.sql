ALTER TABLE "Configuracao" ADD COLUMN "clicksignAditivoTemplateKey" TEXT;

CREATE TABLE "ContratoAditivo" (
    "id" TEXT NOT NULL,
    "contratoId" TEXT NOT NULL,
    "valorAnterior" DOUBLE PRECISION NOT NULL,
    "valorNovo" DOUBLE PRECISION NOT NULL,
    "clicksignEnvelopeId" TEXT,
    "clicksignDocumentKey" TEXT,
    "clicksignEnviadoEm" TIMESTAMP(3),
    "criadoPorId" TEXT,
    "criadoPorNome" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContratoAditivo_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ContratoAditivo_contratoId_idx" ON "ContratoAditivo"("contratoId");

ALTER TABLE "ContratoAditivo" ADD CONSTRAINT "ContratoAditivo_contratoId_fkey" FOREIGN KEY ("contratoId") REFERENCES "Contrato"("id") ON DELETE CASCADE ON UPDATE CASCADE;
