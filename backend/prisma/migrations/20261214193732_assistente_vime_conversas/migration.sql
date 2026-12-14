-- CreateTable
CREATE TABLE "AssistenteConversa" (
    "id" TEXT NOT NULL,
    "usuarioId" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "canal" TEXT NOT NULL DEFAULT 'WEB',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AssistenteConversa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssistenteMensagem" (
    "id" TEXT NOT NULL,
    "conversaId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "conteudo" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssistenteMensagem_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "AssistenteConversa" ADD CONSTRAINT "AssistenteConversa_usuarioId_fkey" FOREIGN KEY ("usuarioId") REFERENCES "Usuario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssistenteMensagem" ADD CONSTRAINT "AssistenteMensagem_conversaId_fkey" FOREIGN KEY ("conversaId") REFERENCES "AssistenteConversa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

