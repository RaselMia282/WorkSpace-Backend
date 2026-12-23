/**
 * Demo data for local development and the Postman collection.
 *   npm run seed
 * Creates verified users with known passwords, a demo organization with
 * OWNER/ADMIN/MEMBER memberships and a second organization for isolation tests.
 * Idempotent. Refuses to run when NODE_ENV=production.
 */
import "dotenv/config";
import bcrypt from "bcryptjs";
import { prisma } from "../../src/lib/prisma";

const PASSWORD = process.env.SEED_PASSWORD || "Password123";

const users = [
  { key: "owner", name: "Demo Owner", email: "owner@workspace.test" },
  { key: "admin", name: "Demo Admin", email: "admin@workspace.test" },
  { key: "member", name: "Demo Member", email: "member@workspace.test" },
  {
    key: "outsider",
    name: "Other Company Owner",
    email: "outsider@workspace.test",
  },
] as const;

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to seed demo users in production");
  }
  const passwordHash = await bcrypt.hash(
    PASSWORD,
    Number(process.env.BCRYPT_SALT_ROUNDS) || 12,
  );
  const ids: Record<string, string> = {};
  for (const user of users) {
    const row = await prisma.user.upsert({
      where: { email: user.email },
      update: {
        name: user.name,
        passwordHash,
        status: "ACTIVE",
        deletedAt: null,
      },
      create: {
        name: user.name,
        email: user.email,
        passwordHash,
        emailVerifiedAt: new Date(),
        // Skips the first-login welcome email.
        lastLoginAt: new Date(),
        authAccounts: {
          create: { provider: "CREDENTIAL", providerAccountId: user.email },
        },
      },
      select: { id: true },
    });
    ids[user.key] = row.id;
  }

  const organization = async (slug: string, name: string, ownerId: string) =>
    prisma.organization.upsert({
      where: { slug },
      update: { deletedAt: null, name },
      create: {
        slug,
        name,
        description: "Seeded for local testing",
        createdById: ownerId,
      },
      select: { id: true, slug: true },
    });

  const demo = await organization(
    "workspace-demo",
    "WorkSpace Demo",
    ids.owner,
  );
  const other = await organization(
    "other-company",
    "Other Company",
    ids.outsider,
  );

  const membership = (
    organizationId: string,
    userId: string,
    role: "OWNER" | "ADMIN" | "MEMBER",
  ) =>
    prisma.organizationMember.upsert({
      where: { organizationId_userId: { organizationId, userId } },
      update: { role, status: "ACTIVE" },
      create: {
        organizationId,
        userId,
        role,
        status: "ACTIVE",
        joinedAt: new Date(),
      },
    });
  await membership(demo.id, ids.owner, "OWNER");
  await membership(demo.id, ids.admin, "ADMIN");
  await membership(demo.id, ids.member, "MEMBER");
  await membership(other.id, ids.outsider, "OWNER");

  console.log("Seeded demo data. Password for every user:", PASSWORD);
  console.table(
    users.map((user) => ({
      role: user.key,
      email: user.email,
      id: ids[user.key],
    })),
  );
  console.table([
    { organization: "WorkSpace Demo", slug: demo.slug, id: demo.id },
    { organization: "Other Company", slug: other.slug, id: other.id },
  ]);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
