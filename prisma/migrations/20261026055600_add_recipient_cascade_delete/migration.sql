-- Drop existing FK, re-add with ON DELETE CASCADE so that deleting
-- a Recipient automatically removes all referencing ScheduledEmail rows.
ALTER TABLE "ScheduledEmail" DROP CONSTRAINT "ScheduledEmail_recipientId_fkey";
ALTER TABLE "ScheduledEmail" ADD CONSTRAINT "ScheduledEmail_recipientId_fkey"
  FOREIGN KEY ("recipientId") REFERENCES "Recipient"("id") ON DELETE CASCADE ON UPDATE CASCADE;
