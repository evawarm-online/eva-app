-- AlterTable: add authorization attestation fields to RecipientList
ALTER TABLE "RecipientList"
  ADD COLUMN "authorization_confirmed" BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN "authorized_client_name" VARCHAR(255),
  ADD COLUMN "authorized_by" VARCHAR(255),
  ADD COLUMN "authorization_timestamp" TIMESTAMP(3);
