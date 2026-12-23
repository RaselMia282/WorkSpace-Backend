import assert from "node:assert/strict";
import { test } from "node:test";
import { setupOrganization } from "./organization.fixture";

test("Projects and project members", async (t) => {
  const {
    prisma,
    request,
    base,
    other,
    owner,
    admin,
    member,
    outsider,
    user,
    organizationId,
  } = await setupOrganization(t);
  const workspace = (
    await request("POST", base + "/workspaces", owner, 201, {
      name: "Engineering",
    })
  ).data;
  const otherWorkspace = (
    await request("POST", other + "/workspaces", outsider, 201, {
      name: "Other",
    })
  ).data;
  const projectsOf = (ws: string) => `${base}/workspaces/${ws}/projects`;
  let projectId = "";
  let privateId = "";

  await t.test(
    "only owners and admins create projects; creator becomes manager",
    async () => {
      await request("POST", projectsOf(workspace.id), member, 403, {
        name: "Nope",
      });
      await request("POST", projectsOf(otherWorkspace.id), owner, 404, {
        name: "Cross tenant",
      });
      await request("POST", projectsOf(workspace.id), owner, 400, {
        name: "Bad dates",
        startDate: "2027-02-01",
        dueDate: "2027-01-01",
      });
      const created = await request(
        "POST",
        projectsOf(workspace.id),
        admin,
        201,
        {
          name: "Mobile Banking App",
          description: "Customer app",
          startDate: "2027-01-01",
          dueDate: "2027-06-30",
        },
      );
      assert.equal(created.data.projectKey, "MBA");
      assert.equal(created.data.status, "PLANNING");
      assert.equal(created.data.visibility, "ORGANIZATION");
      projectId = created.data.id;
      const managers = await prisma.projectMember.findMany({
        where: { projectId },
      });
      assert.deepEqual(
        managers.map((m) => [m.userId, m.role]),
        [[admin.id, "MANAGER"]],
      );
      const duplicate = await request(
        "POST",
        projectsOf(workspace.id),
        owner,
        201,
        {
          name: "Mobile Banking App",
        },
      );
      assert.equal(duplicate.data.projectKey, "MBA2");
      await request("POST", projectsOf(workspace.id), owner, 409, {
        name: "Explicit",
        projectKey: "MBA",
      });
      privateId = (
        await request("POST", projectsOf(workspace.id), owner, 201, {
          name: "Secret Plan",
          visibility: "PRIVATE",
        })
      ).data.id;
    },
  );

  await t.test("private projects are hidden from non-members", async () => {
    const asMember = await request("GET", base + "/projects", member, 200);
    const ids = asMember.data.map((p: { id: string }) => p.id);
    assert.ok(ids.includes(projectId));
    assert.ok(!ids.includes(privateId));
    await request("GET", `${base}/projects/${privateId}`, member, 404);
    const asOwner = await request(
      "GET",
      base + "/projects?limit=1",
      owner,
      200,
    );
    assert.equal(asOwner.pagination.total, 3);
    await request("GET", `${base}/projects/${projectId}`, outsider, 404);
    await request("GET", `${other}/projects/${projectId}`, outsider, 404);
    const filtered = await request(
      "GET",
      `${base}/projects?search=secret`,
      owner,
      200,
    );
    assert.equal(filtered.data.length, 1);
  });

  await t.test(
    "org members read but cannot edit organization projects",
    async () => {
      const detail = await request(
        "GET",
        `${base}/projects/${projectId}`,
        member,
        200,
      );
      assert.equal(detail.data.permissions.canView, true);
      assert.equal(detail.data.permissions.canContribute, false);
      await request("PATCH", `${base}/projects/${projectId}`, member, 403, {
        status: "ACTIVE",
      });
    },
  );

  await t.test(
    "project members: add, role change, last manager protection",
    async () => {
      const members = `${base}/projects/${projectId}/members`;
      await request("POST", members, admin, 400, { userId: outsider.id });
      const added = await request("POST", members, admin, 201, {
        userId: member.id,
        role: "MEMBER",
      });
      await request("POST", members, admin, 409, { userId: member.id });
      await request("POST", members, member, 403, { userId: owner.id });

      const detail = await request(
        "GET",
        `${base}/projects/${projectId}`,
        member,
        200,
      );
      assert.equal(detail.data.permissions.canContribute, true);
      assert.equal(detail.data.permissions.canManage, false);

      const managerRow = await prisma.projectMember.findFirstOrThrow({
        where: { projectId, userId: admin.id },
      });
      await request("PATCH", `${members}/${managerRow.id}`, admin, 409, {
        role: "MEMBER",
      });
      await request("DELETE", `${members}/${managerRow.id}`, admin, 409);
      await request("PATCH", `${members}/${added.data.id}`, admin, 200, {
        role: "MANAGER",
      });
      const updated = await request(
        "PATCH",
        `${base}/projects/${projectId}`,
        member,
        200,
        {
          status: "ACTIVE",
        },
      );
      assert.equal(updated.data.status, "ACTIVE");

      const notified = await prisma.notification.findMany({
        where: { organizationId, userId: member.id, type: "PROJECT_UPDATED" },
      });
      assert.ok(notified.length >= 1);

      // A member can leave on their own.
      const late = await user("Late");
      await prisma.organizationMember.create({
        data: { organizationId, userId: late.id, role: "MEMBER" },
      });
      const lateRow = await request("POST", members, admin, 201, {
        userId: late.id,
        role: "VIEWER",
      });
      await request("DELETE", `${members}/${lateRow.data.id}`, late, 200);
      const list = await request("GET", members, member, 200);
      assert.equal(list.pagination.total, 2);
    },
  );

  await t.test("archived projects are read-only until restored", async () => {
    await request("DELETE", `${base}/projects/${projectId}`, owner, 200);
    await request("DELETE", `${base}/projects/${projectId}`, owner, 409);
    await request("PATCH", `${base}/projects/${projectId}`, owner, 409, {
      name: "Renamed",
    });
    const active = await request("GET", base + "/projects", owner, 200);
    assert.ok(!active.data.some((p: { id: string }) => p.id === projectId));
    await request("POST", `${base}/projects/${projectId}/restore`, owner, 200);
    await request("PATCH", `${base}/projects/${projectId}`, owner, 200, {
      name: "Renamed",
    });
  });

  await t.test("project activity records the changes", async () => {
    const activity = await request(
      "GET",
      `${base}/projects/${projectId}/activity`,
      member,
      200,
    );
    const actions = activity.data.map((a: { action: string }) => a.action);
    for (const action of [
      "project.created",
      "project.member_added",
      "project.archived",
      "project.restored",
    ]) {
      assert.ok(actions.includes(action), action);
    }
  });
});
