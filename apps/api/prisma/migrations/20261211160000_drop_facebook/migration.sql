-- Facebook sign-in removed
DELETE FROM "SocialAccount" WHERE "provider" = 'facebook';

-- AlterEnum
BEGIN;
CREATE TYPE "Provider_new" AS ENUM ('google');
ALTER TABLE "SocialAccount" ALTER COLUMN "provider" TYPE "Provider_new" USING ("provider"::text::"Provider_new");
ALTER TYPE "Provider" RENAME TO "Provider_old";
ALTER TYPE "Provider_new" RENAME TO "Provider";
DROP TYPE "public"."Provider_old";
COMMIT;
