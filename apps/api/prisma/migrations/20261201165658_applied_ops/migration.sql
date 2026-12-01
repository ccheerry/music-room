-- CreateTable
CREATE TABLE "AppliedOp" (
    "userId" UUID NOT NULL,
    "key" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppliedOp_pkey" PRIMARY KEY ("userId","key")
);

-- CreateIndex
CREATE INDEX "AppliedOp_userId_createdAt_idx" ON "AppliedOp"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "AppliedOp" ADD CONSTRAINT "AppliedOp_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
