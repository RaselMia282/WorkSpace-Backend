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
  const admin = await user("admin");
  const member = await user("member");
  const outside = await user("outside");
  const inactive = await user("inactive");
  const removed = await user("removed");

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
    await request("GET", "", "", 401);
    await request("GET", "", "invalid", 401);
    await request("POST", "", owner.token, 400, { name: "  " });
    await request("POST", "", owner.token, 400, {
      name: "Example",
      createdById: outside.id,
    });
    await request("GET", "/not-a-uuid", owner.token, 400);
    await request("GET", "?limit=0", owner.token, 400);
    await prisma.user.update({
      where: { id: outside.id },
      data: { status: "SUSPENDED" },
    });
    await request("GET", "", outside.token, 403);
    await prisma.user.update({
      where: { id: outside.id },
      data: { status: "ACTIVE" },
    });
  });
  await t.test("login cookie authenticates organization requests", async () => {
    const response = await fetch(base + "/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: owner.email, password }),
    });
    assert.equal(response.status, 200);
    const cookie = response.headers
      .getSetCookie()
      .find((value) => value.startsWith("accessToken="));
    assert.ok(cookie);
    const headers = { Cookie: cookie.split(";")[0] };
    const list = await fetch(base + "/organizations", { headers });
    assert.equal(list.status, 200);
    assert.deepEqual((await list.json()).data, []);
    const denied = await fetch(base + "/organizations", {
      method: "POST",
      headers: {
        ...headers,
        "Content-Type": "application/json",
        "Sec-Fetch-Site": "cross-site",
      },
      body: JSON.stringify({ name: "Denied " + run }),
    });
    assert.equal(denied.status, 403);
  });

  const name = "ABC Software Ltd " + run;
  const { data: org } = await request("POST", "", owner.token, 201, {
    name,
    description: "Test",
  });
  const path = "/" + org.id;
  const transfer = path + "/transfer-owner";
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

  await prisma.organizationMember.createMany({
    data: [
      { organizationId: org.id, userId: admin.id, role: "ADMIN" },
      { organizationId: org.id, userId: member.id, role: "MEMBER" },
      {
        organizationId: org.id,
        userId: inactive.id,
        role: "MEMBER",
        status: "SUSPENDED",
      },
      {
        organizationId: org.id,
        userId: removed.id,
        role: "MEMBER",
        status: "REMOVED",
      },
    ],
  });
  const { data: other } = await request("POST", "", outside.token, 201, {
    name: "অফিস " + run,
  });
  await t.test(
    "membership isolates reads, updates, deletes and lists",
    async () => {
      for (const actor of [outside, inactive, removed]) {
        await request("GET", path, actor.token, 404);
        await request("PATCH", path, actor.token, 404, { name: "Change" });
        await request("DELETE", path, actor.token, 404);
        const list = await request("GET", "", actor.token, 200);
        assert.ok(!list.data.some((row: any) => row.id === org.id));
      }
      assert.equal(
        (await request("GET", path, member.token, 200)).data.id,
        org.id,
      );
      const list = await request("GET", "?page=1&limit=1", owner.token, 200);
      assert.deepEqual(list.pagination, {
        page: 1,
        limit: 1,
        total: 1,
        totalPages: 1,
      });
      assert.deepEqual(
        list.data.map((row: any) => row.id),
        [org.id],
      );
      assert.deepEqual(
        (await request("GET", "?page=2&limit=1", owner.token, 200)).data,
        [],
      );
    },
  );

  await t.test(
    "organization guard checks the role before controller validation",
    async () => {
      for (const actor of [owner, admin, member]) {
        await request("GET", path, actor.token, 200);
      }
      await request("PATCH", path, member.token, 403, {});
      await request("DELETE", path, member.token, 403);
      await request("POST", transfer, admin.token, 403, {});
      await request("POST", transfer, member.token, 403, {});
      for (const actor of [outside, inactive, removed]) {
        await request("POST", transfer, actor.token, 404, {});
      }
    },
  );

  await t.test(
    "an owner in one organization can be a member in another",
    async () => {
      await prisma.organizationMember.create({
        data: { organizationId: other.id, userId: owner.id, role: "MEMBER" },
      });
      const otherPath = "/" + other.id;
      await request("GET", otherPath, owner.token, 200);
      await request("PATCH", otherPath, owner.token, 403, { name: "Change" });
      await request("DELETE", otherPath, owner.token, 403);
      await request("POST", otherPath + "/transfer-owner", owner.token, 403, {
        newOwnerId: owner.id,
      });
      await request("DELETE", otherPath, outside.token, 200);
      await request("GET", otherPath, owner.token, 404);
    },
  );

  await t.test(
    "owner/admin updates, validation and owner-only deletion",
    async () => {
      await request("PATCH", path, member.token, 403, { name: "Change" });
      await request("PATCH", path, admin.token, 400, { role: "OWNER" });
      await request("PATCH", path, admin.token, 400, {});
      await request("PATCH", path, owner.token, 409, { slug: other.slug });
      await request("PATCH", path, owner.token, 200, { description: null });
      const { data } = await request("PATCH", path, admin.token, 200, {
        name: "Updated",
      });
      assert.equal(data.name, "Updated");
      assert.equal(data.description, null);
      assert.equal(data.slug, org.slug);
      await request("DELETE", path, admin.token, 403);
    },
  );

  await t.test(
    "transfer requires another eligible member and the current owner",
    async () => {
      await request("POST", transfer, admin.token, 403, {
        newOwnerId: admin.id,
      });
      await request("POST", transfer, owner.token, 400, { newOwnerId: "bad" });
      for (const target of [owner, outside, inactive, removed]) {
        await request("POST", transfer, owner.token, 400, {
          newOwnerId: target.id,
        });
      }
      assert.equal((await membership(owner.id)).role, "OWNER");
    },
  );

  await t.test(
    "concurrent transfers leave one owner and revoke the previous owner's rights",
    async () => {
      const responses = await Promise.all(
        [member, admin].map((target) =>
          fetch(base + "/organizations" + transfer, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: "Bearer " + owner.token,
            },
            body: JSON.stringify({ newOwnerId: target.id }),
          }),
        ),
      );
      const statuses = responses.map((r) => r.status).sort();
      assert.equal(statuses[0], 200);
      assert.ok([403, 409].includes(statuses[1]), statuses.join(","));
      const current = [member, admin][responses.findIndex((r) => r.ok)];
      assert.equal((await membership(current.id)).role, "OWNER");
      assert.equal((await membership(owner.id)).role, "ADMIN");
      assert.equal(
        await prisma.organizationMember.count({
          where: { organizationId: org.id, role: "OWNER" },
        }),
        1,
      );
      await request("DELETE", path, owner.token, 403);
      await request("DELETE", path, current.token, 200);
      await request("GET", path, current.token, 404);
      await request("PATCH", path, current.token, 404, { name: "Change" });
      assert.equal(
        (await request("GET", "", current.token, 200)).pagination.total,
        0,
      );
      const deleted = await prisma.organization.findUniqueOrThrow({
        where: { id: org.id },
      });
      assert.ok(deleted.deletedAt);
      assert.equal(deleted.createdById, owner.id);
    },
  );
});
