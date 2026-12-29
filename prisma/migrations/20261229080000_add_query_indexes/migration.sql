-- CreateIndex
CREATE INDEX "ScheduledEmail_schedulePlanId_status_idx" ON "ScheduledEmail"("schedulePlanId", "status");

-- CreateIndex
CREATE INDEX "ScheduledEmail_status_scheduledAt_idx" ON "ScheduledEmail"("status", "scheduledAt");

-- CreateIndex
CREATE INDEX "ScheduledEmail_clientId_status_idx" ON "ScheduledEmail"("clientId", "status");

-- CreateIndex
CREATE INDEX "ScheduledEmail_scheduledAt_idx" ON "ScheduledEmail"("scheduledAt");

-- CreateIndex
CREATE INDEX "ScheduledEmail_inboxId_idx" ON "ScheduledEmail"("inboxId");

-- CreateIndex
CREATE INDEX "ScheduledEmail_recipientId_idx" ON "ScheduledEmail"("recipientId");

-- CreateIndex
CREATE INDEX "ActivityLog_category_createdAt_idx" ON "ActivityLog"("category", "createdAt");

-- CreateIndex
CREATE INDEX "ActivityLog_createdAt_idx" ON "ActivityLog"("createdAt");

