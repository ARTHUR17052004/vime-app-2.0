-- CreateTable
CREATE TABLE "KanbanLista" (
    "id" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "cor" TEXT,
    "posicao" INTEGER NOT NULL DEFAULT 0,
    "fixada" BOOLEAN NOT NULL DEFAULT false,
    "arquivada" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KanbanLista_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KanbanCartao" (
    "id" TEXT NOT NULL,
    "listaId" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "descricao" TEXT,
    "posicao" INTEGER NOT NULL DEFAULT 0,
    "concluido" BOOLEAN NOT NULL DEFAULT false,
    "dataInicio" TIMESTAMP(3),
    "dataEntrega" TIMESTAMP(3),
    "arquivado" BOOLEAN NOT NULL DEFAULT false,
    "criadoPorNome" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KanbanCartao_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KanbanEtiqueta" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "cor" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KanbanEtiqueta_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KanbanCartaoEtiqueta" (
    "cartaoId" TEXT NOT NULL,
    "etiquetaId" TEXT NOT NULL,

    CONSTRAINT "KanbanCartaoEtiqueta_pkey" PRIMARY KEY ("cartaoId","etiquetaId")
);

-- CreateTable
CREATE TABLE "KanbanChecklist" (
    "id" TEXT NOT NULL,
    "cartaoId" TEXT NOT NULL,
    "titulo" TEXT NOT NULL,
    "posicao" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KanbanChecklist_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KanbanChecklistItem" (
    "id" TEXT NOT NULL,
    "checklistId" TEXT NOT NULL,
    "texto" TEXT NOT NULL,
    "concluido" BOOLEAN NOT NULL DEFAULT false,
    "posicao" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "KanbanChecklistItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KanbanAtividade" (
    "id" TEXT NOT NULL,
    "cartaoId" TEXT NOT NULL,
    "texto" TEXT NOT NULL,
    "autorNome" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KanbanAtividade_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "KanbanLista_posicao_idx" ON "KanbanLista"("posicao");

-- CreateIndex
CREATE INDEX "KanbanCartao_listaId_idx" ON "KanbanCartao"("listaId");

-- CreateIndex
CREATE INDEX "KanbanCartao_posicao_idx" ON "KanbanCartao"("posicao");

-- CreateIndex
CREATE INDEX "KanbanChecklist_cartaoId_idx" ON "KanbanChecklist"("cartaoId");

-- CreateIndex
CREATE INDEX "KanbanChecklistItem_checklistId_idx" ON "KanbanChecklistItem"("checklistId");

-- CreateIndex
CREATE INDEX "KanbanAtividade_cartaoId_idx" ON "KanbanAtividade"("cartaoId");

-- AddForeignKey
ALTER TABLE "KanbanCartao" ADD CONSTRAINT "KanbanCartao_listaId_fkey" FOREIGN KEY ("listaId") REFERENCES "KanbanLista"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KanbanCartaoEtiqueta" ADD CONSTRAINT "KanbanCartaoEtiqueta_cartaoId_fkey" FOREIGN KEY ("cartaoId") REFERENCES "KanbanCartao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KanbanCartaoEtiqueta" ADD CONSTRAINT "KanbanCartaoEtiqueta_etiquetaId_fkey" FOREIGN KEY ("etiquetaId") REFERENCES "KanbanEtiqueta"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KanbanChecklist" ADD CONSTRAINT "KanbanChecklist_cartaoId_fkey" FOREIGN KEY ("cartaoId") REFERENCES "KanbanCartao"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KanbanChecklistItem" ADD CONSTRAINT "KanbanChecklistItem_checklistId_fkey" FOREIGN KEY ("checklistId") REFERENCES "KanbanChecklist"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KanbanAtividade" ADD CONSTRAINT "KanbanAtividade_cartaoId_fkey" FOREIGN KEY ("cartaoId") REFERENCES "KanbanCartao"("id") ON DELETE CASCADE ON UPDATE CASCADE;
