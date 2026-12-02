-- AlterTable
ALTER TABLE "Event" ADD COLUMN     "beaconMajor" INTEGER,
ADD COLUMN     "beaconMinor" INTEGER,
ADD COLUMN     "beaconUuid" UUID,
ADD COLUMN     "genre" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Event_beaconUuid_beaconMajor_beaconMinor_key" ON "Event"("beaconUuid", "beaconMajor", "beaconMinor");
