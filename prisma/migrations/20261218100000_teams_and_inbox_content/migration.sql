-- CreateTable: TeamMember
CREATE TABLE "TeamMember" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "role" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamMember_pkey" PRIMARY KEY ("id")
);

-- AlterTable: add teamMemberId and defaultMessageSetId to Inbox
ALTER TABLE "Inbox"
  ADD COLUMN "teamMemberId" TEXT,
  ADD COLUMN "defaultMessageSetId" TEXT;

-- AddForeignKey
ALTER TABLE "Inbox" ADD CONSTRAINT "Inbox_teamMemberId_fkey"
  FOREIGN KEY ("teamMemberId") REFERENCES "TeamMember"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Inbox" ADD CONSTRAINT "Inbox_defaultMessageSetId_fkey"
  FOREIGN KEY ("defaultMessageSetId") REFERENCES "MessageSet"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
