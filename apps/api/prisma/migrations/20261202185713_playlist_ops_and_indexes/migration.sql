-- Trigram indexes: ILIKE searches on names.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Keys stored before this migration name no playlist nor operation; they only
-- protect retries of the last week, dropping them is safe.
DELETE FROM "AppliedOp";

-- DropIndex
DROP INDEX "AppliedOp_userId_createdAt_idx";

-- AlterTable
ALTER TABLE "AppliedOp" ADD COLUMN     "opHash" TEXT NOT NULL,
ADD COLUMN     "playlistId" UUID NOT NULL;

-- CreateIndex
CREATE INDEX "ActionLog_deviceId_idx" ON "ActionLog"("deviceId");

-- CreateIndex
CREATE INDEX "ActionLog_createdAt_idx" ON "ActionLog"("createdAt");

-- CreateIndex
CREATE INDEX "AppliedOp_createdAt_idx" ON "AppliedOp"("createdAt");

-- CreateIndex
CREATE INDEX "AppliedOp_playlistId_idx" ON "AppliedOp"("playlistId");

-- CreateIndex
CREATE INDEX "Event_createdAt_id_idx" ON "Event"("createdAt" DESC, "id");

-- CreateIndex
CREATE INDEX "Event_name_trgm_idx" ON "Event" USING GIN ("name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "EventTrack_suggestedById_idx" ON "EventTrack"("suggestedById");

-- CreateIndex
CREATE INDEX "Playlist_createdAt_id_idx" ON "Playlist"("createdAt" DESC, "id");

-- CreateIndex
CREATE INDEX "Playlist_name_trgm_idx" ON "Playlist" USING GIN ("name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "PlaylistEntry_addedById_idx" ON "PlaylistEntry"("addedById");

-- CreateIndex
CREATE INDEX "RefreshToken_deviceId_idx" ON "RefreshToken"("deviceId");

-- CreateIndex
CREATE INDEX "User_displayName_trgm_idx" ON "User" USING GIN ("displayName" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "Vote_userId_idx" ON "Vote"("userId");

-- AddForeignKey
ALTER TABLE "AppliedOp" ADD CONSTRAINT "AppliedOp_playlistId_fkey" FOREIGN KEY ("playlistId") REFERENCES "Playlist"("id") ON DELETE CASCADE ON UPDATE CASCADE;
