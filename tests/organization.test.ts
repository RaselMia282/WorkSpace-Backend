import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import bcrypt from "bcryptjs";

// Run against a separate, migrated PostgreSQL database.
test("Organization API", async (t) => {
  if (!process.env.TEST_DATABASE_URL)
    throw new Error("Set TEST_DATABASE_URL to a test database");
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  process.env.JWT_ACCESS_SECRET = randomUUID();
  process.env.JWT_REFRESH_SECRET = randomUUID();
  process.env.JWT_ACCESS_EXPIRES_IN = "5m";
  process.env.JWT_REFRESH_EXPIRES_IN = "10m";
  const { default: app } = await import("../src/app");
  const { prisma } = await import("../src/lib/prisma");
  const { jwtUtilis } = await import("../src/utils/jwt");
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}/api/v1`;
  const run = randomUUID();
  const password = "Test9-" + randomUUID();
  const userIds: string[] = [];
  t.after(async () => {
    server.close();
    await prisma.organizationMember.deleteMany({
      where: { organization: { createdById: { in: userIds } } },
    });
    await prisma.organization.deleteMany({
      where: { createdById: { in: userIds } },
    });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  });
  async function user(name: string) {
    const { id, email } = await prisma.user.create({
      data: {
        name,
        email: `${name}-${run}@example.org`,
        emailVerifiedAt: new Date(),
        lastLoginAt: new Date(),
        passwordHash: await bcrypt.hash(password, 4),
      },
    });
    userIds.push(id);
    const token = jwtUtilis.createToken(
      { id, email },
      process.env.JWT_ACCESS_SECRET!,
      "5m",
    );
    return { id, email, token };
  }
  const owner = await user("owner");
  const outside = await user("outside");

  async function request(
    method: string,
    path: string,
    token: string,
    expected: number,
    body?: unknown,
  ) {
    const response = await fetch(base + "/organizations" + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    assert.equal(response.status, expected, JSON.stringify(result));
    assert.equal(result.success, expected < 400);
    if (expected >= 400) assert.ok(result.code && "errors" in result);
    return result;
  }

  await t.test("authentication, validation, and protected fields", async () => {
    await request("POST", "", "", 401);
    await request("POST", "", "invalid", 401);
    await request("POST", "", owner.token, 400, { name: "  " });
    await request("POST", "", owner.token, 400, {
      name: "Example",
      createdById: outside.id,
    });
    await prisma.user.update({
      where: { id: outside.id },
      data: { status: "SUSPENDED" },
    });
    await request("POST", "", outside.token, 403);
    await prisma.user.update({
      where: { id: outside.id },
      data: { status: "ACTIVE" },
    });
  });

  const name = "ABC Software Ltd " + run;
  const { data: org } = await request("POST", "", owner.token, 201, {
    name,
    description: "Test",
  });
  const path = "/" + org.id;
  const membership = (userId: string) =>
    prisma.organizationMember.findUniqueOrThrow({
      where: { organizationId_userId: { organizationId: org.id, userId } },
    });

  await t.test(
    "creation assigns one active owner and enforces unique slugs",
    async () => {
      assert.equal(org.slug, "abc-software-ltd-" + run);
      assert.equal(org.createdById, owner.id);
      const initial = await membership(owner.id);
      assert.equal(initial.role, "OWNER");
      assert.equal(initial.status, "ACTIVE");
      assert.ok(initial.joinedAt);
      await request("POST", "", owner.token, 409, {
        name: "Duplicate",
        slug: org.slug,
      });
      assert.equal(
        await prisma.organizationMember.count({
          where: { organizationId: org.id },
        }),
        1,
      );
    },
  );
});
