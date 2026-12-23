import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { TestContext } from "node:test";
import assert from "node:assert/strict";

export async function setupOrganization(t: TestContext) {
  if (!process.env.TEST_DATABASE_URL)
    throw new Error("Set TEST_DATABASE_URL to a migrated test database");
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  process.env.JWT_ACCESS_SECRET = randomUUID();
  const { default: app } = await import("../src/app");
  const { prisma } = await import("../src/lib/prisma");
  const { jwtUtilis } = await import("../src/utils/jwt");
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const url = `http://127.0.0.1:${address.port}/api/v1`;
  const ids: string[] = [];
  t.after(async () => {
    server.close();
    const where = { createdById: { in: ids } };
    // Rows from the project management modules reference the organization.
    // Deleting projects cascades to members, milestones, tasks and task children.
    const owned = { organization: where };
    await prisma.project.deleteMany({ where: owned });
    await prisma.label.deleteMany({ where: owned });
    await prisma.workspace.deleteMany({ where: owned });
    await prisma.aIGeneration.deleteMany({ where: owned });
    await prisma.activityLog.deleteMany({ where: owned });
    await prisma.notification.deleteMany({ where: owned });
    await prisma.organizationInvitation.deleteMany({
      where: { organization: where },
    });
    await prisma.organizationMember.deleteMany({
      where: { organization: where },
    });
    await prisma.organization.deleteMany({ where });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  });
  async function user(name: string) {
    const { id, email } = await prisma.user.create({
      data: {
        name,
        email: randomUUID() + "@example.org",
        emailVerifiedAt: new Date(),
      },
    });
    ids.push(id);
    return {
      id,
      email,
      token: jwtUtilis.createToken(
        { id, email },
        process.env.JWT_ACCESS_SECRET!,
        "5m",
      ),
    };
  }
  async function request(
    method: string,
    path: string,
    actor: { token: string } | null,
    expected: number | number[],
    body?: unknown,
  ) {
    const response = await fetch(url + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(actor ? { Authorization: "Bearer " + actor.token } : {}),
      },
      body: JSON.stringify(body),
    });
    const result = await response.json();
    assert.ok(
      [expected].flat().includes(response.status),
      method + " " + path + " " + response.status + " " + result.code,
    );
    assert.equal(result.success, response.ok);
    if (!response.ok) assert.ok(result.code);
    return result;
  }
  const owner = await user("Owner");
  const admin = await user("Admin");
  const member = await user("Member");
  const outsider = await user("Outside");
  async function createOrganization(actor: typeof owner) {
    return (
      await request("POST", "/organizations", actor, 201, {
        name: "Test " + randomUUID(),
      })
    ).data.id as string;
  }
  const organizationId = await createOrganization(owner);
  const otherId = await createOrganization(outsider);
  const base = "/organizations/" + organizationId;
  const other = "/organizations/" + otherId;
  async function add(actor: typeof owner, role: "ADMIN" | "MEMBER") {
    return prisma.organizationMember.create({
      data: { organizationId, userId: actor.id, role },
    });
  }
  const adminRow = await add(admin, "ADMIN");
  const memberRow = await add(member, "MEMBER");
  return {
    url,
    prisma,
    request,
    user,
    organizationId,
    otherId,
    base,
    other,
    owner,
    admin,
    member,
    outsider,
    adminRow,
    memberRow,
  };
}
