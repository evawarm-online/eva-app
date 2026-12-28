-- AlterTable
ALTER TABLE "ActivityLog" ADD COLUMN     "category" TEXT NOT NULL DEFAULT 'system';

-- AlterTable
ALTER TABLE "AppSettings" ADD COLUMN     "lastCronAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Inbox" ALTER COLUMN "signature" DROP NOT NULL;

-- AlterTable
ALTER TABLE "RecipientList" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- AlterTable
ALTER TABLE "TeamMember" ALTER COLUMN "updatedAt" DROP DEFAULT;

