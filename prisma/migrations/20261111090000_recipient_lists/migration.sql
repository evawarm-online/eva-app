-- CreateTable: RecipientList
CREATE TABLE "RecipientList" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecipientList_pkey" PRIMARY KEY ("id")
);

-- CreateIndex: unique name
CREATE UNIQUE INDEX "RecipientList_name_key" ON "RecipientList"("name");

-- AlterTable: add recipientListId to Recipient
ALTER TABLE "Recipient" ADD COLUMN "recipientListId" TEXT;

-- AddForeignKey
ALTER TABLE "Recipient" ADD CONSTRAINT "Recipient_recipientListId_fkey"
    FOREIGN KEY ("recipientListId") REFERENCES "RecipientList"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

-- DATA MIGRATION: create RecipientList rows from existing groupLabel values
-- and assign recipients to their corresponding list
DO $$
DECLARE
  r RECORD;
  list_id TEXT;
  list_name TEXT;
BEGIN
  FOR r IN
    SELECT DISTINCT COALESCE(NULLIF(TRIM("groupLabel"), ''), 'Imported') as label
    FROM "Recipient"
  LOOP
    list_name := r.label;
    -- Insert list if not already there
    INSERT INTO "RecipientList" ("id", "name", "updatedAt")
    VALUES (gen_random_uuid()::text, list_name, NOW())
    ON CONFLICT ("name") DO NOTHING;

    -- Get the id
    SELECT "id" INTO list_id FROM "RecipientList" WHERE "name" = list_name;

    -- Assign matching recipients
    UPDATE "Recipient"
    SET "recipientListId" = list_id
    WHERE COALESCE(NULLIF(TRIM("groupLabel"), ''), 'Imported') = list_name
      AND "recipientListId" IS NULL;
  END LOOP;
END $$;

