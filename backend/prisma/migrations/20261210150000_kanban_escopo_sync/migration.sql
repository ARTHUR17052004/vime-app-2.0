-- Escopo por conta (locador) + sincronização automática de listas do Kanban
ALTER TABLE "KanbanLista" ADD COLUMN "locadorId" TEXT;
ALTER TABLE "KanbanLista" ADD COLUMN "fonteAutomatica" TEXT;
CREATE INDEX "KanbanLista_locadorId_idx" ON "KanbanLista"("locadorId");

ALTER TABLE "KanbanCartao" ADD COLUMN "origemTipo" TEXT;
ALTER TABLE "KanbanCartao" ADD COLUMN "origemId" TEXT;
CREATE UNIQUE INDEX "KanbanCartao_origemTipo_origemId_key" ON "KanbanCartao"("origemTipo", "origemId");
