-- DropForeignKey
ALTER TABLE "EventTrack" DROP CONSTRAINT "EventTrack_trackId_fkey";

-- DropForeignKey
ALTER TABLE "PlaylistEntry" DROP CONSTRAINT "PlaylistEntry_trackId_fkey";

-- AlterTable
ALTER TABLE "EventTrack" ALTER COLUMN "trackId" SET DATA TYPE BIGINT;

-- AlterTable
ALTER TABLE "PlaylistEntry" ALTER COLUMN "trackId" SET DATA TYPE BIGINT;

-- AlterTable
ALTER TABLE "Track" DROP CONSTRAINT "Track_pkey",
ALTER COLUMN "deezerId" SET DATA TYPE BIGINT,
ADD CONSTRAINT "Track_pkey" PRIMARY KEY ("deezerId");

-- AddForeignKey
ALTER TABLE "EventTrack" ADD CONSTRAINT "EventTrack_trackId_fkey" FOREIGN KEY ("trackId") REFERENCES "Track"("deezerId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlaylistEntry" ADD CONSTRAINT "PlaylistEntry_trackId_fkey" FOREIGN KEY ("trackId") REFERENCES "Track"("deezerId") ON DELETE RESTRICT ON UPDATE CASCADE;

