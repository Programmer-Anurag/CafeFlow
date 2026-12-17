-- CreateEnum
CREATE TYPE "WhatsappBotStep" AS ENUM ('IDLE', 'SELECT_SERVICE', 'ASK_FULL_NAME', 'COLLECT_FIELDS', 'COLLECT_DOCUMENTS');

-- CreateTable
CREATE TABLE "whatsapp_sessions" (
    "id" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "step" "WhatsappBotStep" NOT NULL DEFAULT 'IDLE',
    "service_version_id" TEXT,
    "full_name" TEXT,
    "collected_fields" JSONB NOT NULL DEFAULT '{}',
    "current_field_index" INTEGER NOT NULL DEFAULT 0,
    "active_request_id" TEXT,
    "current_doc_index" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "whatsapp_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "whatsapp_sessions_phone_key" ON "whatsapp_sessions"("phone");
