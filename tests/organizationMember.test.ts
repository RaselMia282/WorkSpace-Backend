import assert from "node:assert/strict";
import { test } from "node:test";
import { setupOrganization } from "./organization.fixture";

test("Organization members", async (t) => {
  const {
    prisma,
    request,
    organizationId,
    otherId,
    base,
    owner,
    admin,
    member,
    outsider,
    adminRow,
    memberRow,
  } = await setupOrganization(t);
  const members = base + "/members";
  const memberPath = members + "/" + memberRow.id;
  const ownerPath =
    members +
    "/" +
    (
      await prisma.organizationMember.findFirstOrThrow({
        where: { organizationId, role: "OWNER" },
      })
    ).id;

  await t.test(
    "only active members can read a paginated, safe roster",
    async () => {
      await request("GET", members, null, 401);
      await request("GET", members, outsider, 404);
      await request("GET", members + "?page=0", member, 400);
      const list = await request("GET", members + "?limit=2", member, 200);
      assert.deepEqual(list.pagination, {
        page: 1,
        limit: 2,
        total: 3,
        totalPages: 2,
      });
      assert.equal(list.data.length, 2);
      const { data } = await request("GET", memberPath, admin, 200);
      assert.equal(data.user.id, member.id);
      assert.deepEqual(Object.keys(data.user).sort(), [
        "avatarUrl",
        "email",
        "id",
        "name",
      ]);
      await request("GET", members + "/invalid", owner, 400);
      const foreign = (
        await prisma.organizationMember.findFirstOrThrow({
          where: { organizationId: otherId },
        })
      ).id;
      await request("GET", members + "/" + foreign, owner, 404);
      await request("PATCH", members + "/" + foreign + "/role", owner, 404, {
        role: "ADMIN",
      });
      await request("DELETE", members + "/" + foreign, owner, 404);
    },
  );
  await t.test(
    "ownership is protected and role updates are owner-only",
    async () => {
      await request("POST", base + "/leave", owner, 409);
      await request("DELETE", ownerPath, admin, 409);
      await request("PATCH", ownerPath + "/role", owner, 409, {
        role: "ADMIN",
      });
      await request("PATCH", ownerPath + "/status", admin, 409, {
        status: "SUSPENDED",
      });
      await request("PATCH", memberPath + "/role", member, 403, {
        role: "ADMIN",
      });
      await request("PATCH", memberPath + "/role", admin, 403, {
        role: "ADMIN",
      });
      await request("PATCH", memberPath + "/role", owner, 400, {
        role: "OWNER",
      });
      await request("PATCH", memberPath + "/role", owner, 400, {
        role: "MEMBER",
        userId: owner.id,
      });
      const promoted = await request(
        "PATCH",
        memberPath + "/role",
        owner,
        200,
        { role: "ADMIN" },
      );
      assert.equal(promoted.data.role, "ADMIN");
      await request("DELETE", memberPath, admin, 403);
      await request("PATCH", memberPath + "/role", owner, 200, {
        role: "MEMBER",
      });
    },
  );
  await t.test(
    "suspension, reactivation and removal take effect with the same token",
    async () => {
      await request("PATCH", memberPath + "/status", member, 403, {
        status: "ACTIVE",
      });
      await request("PATCH", memberPath + "/status", admin, 400, {
        status: "REMOVED",
      });
      await request("PATCH", memberPath + "/status", admin, 200, {
        status: "SUSPENDED",
      });
      await request("GET", members, member, 404);
      await request("GET", base + "/workspaces", member, 404);
      await request("PATCH", memberPath + "/status", admin, 200, {
        status: "ACTIVE",
      });
      await request("GET", members, member, 200);
      await request("DELETE", memberPath, member, 403);
      const removed = await request("DELETE", memberPath, admin, 200);
      assert.equal(removed.data.status, "REMOVED");
      await request("GET", memberPath, owner, 404);
      await request("PATCH", memberPath + "/status", owner, 404, {
        status: "ACTIVE",
      });
      await request("GET", base, member, 404);
      await request("GET", base + "/workspaces", member, 404);
      await request("POST", base + "/workspaces", member, 404, {
        name: "Test",
      });
      assert.equal(
        (await request("GET", members, owner, 200)).pagination.total,
        2,
      );
    },
  );
  await t.test("leave removes only the signed-in member", async () => {
    const left = await request("POST", base + "/leave", admin, 200);
    assert.equal(left.data.id, adminRow.id);
    assert.equal(left.data.status, "REMOVED");
    await request("GET", members, admin, 404);
    await request("GET", ownerPath, owner, 200);
  });
});
