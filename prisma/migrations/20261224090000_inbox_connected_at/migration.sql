-- Add connectedAt timestamp to Inbox to preserve initial/latest connection date separately from lastChecked
ALTER TABLE "Inbox" ADD COLUMN IF NOT EXISTS "connectedAt" TIMESTAMP(3);

-- Backfill existing connected inboxes from lastChecked or createdAt
UPDATE "Inbox"
SET "connectedAt" = COALESCE("lastChecked", "createdAt")
WHERE "connectionStatus" IN ('connected', 'demo_connected')
  AND "connectedAt" IS NULL;
