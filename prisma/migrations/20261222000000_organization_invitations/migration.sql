-- CreateTable
CREATE TABLE "organization_invitations" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "role" "OrganizationRole" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "invitedById" UUID NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organization_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "organization_invitations_tokenHash_key" ON "organization_invitations"("tokenHash");

-- CreateIndex
CREATE INDEX "organization_invitations_organizationId_email_idx" ON "organization_invitations"("organizationId", "email");

-- AddForeignKey
ALTER TABLE "organization_invitations" ADD CONSTRAINT "organization_invitations_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_invitations" ADD CONSTRAINT "organization_invitations_invitedById_fkey" FOREIGN KEY ("invitedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Expired invitations are closed in the same transaction as their replacement.
CREATE UNIQUE INDEX "organization_invitations_open_email_key"
ON "organization_invitations" ("organizationId", "email")
WHERE "acceptedAt" IS NULL AND "revokedAt" IS NULL;

ALTER TABLE "organization_invitations"
  ADD CONSTRAINT "organization_invitations_non_owner" CHECK ("role" <> 'OWNER'),
  ADD CONSTRAINT "organization_invitations_state" CHECK ("acceptedAt" IS NULL OR "revokedAt" IS NULL),
  ADD CONSTRAINT "organization_invitations_normalized_email" CHECK ("email" = lower(trim("email")));
