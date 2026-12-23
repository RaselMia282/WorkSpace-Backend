import assert from "node:assert/strict";
import { test } from "node:test";
import { setupOrganization } from "./organization.fixture";

test("Milestones", async (t) => {
  const { request, base, other, owner, member, outsider } =
    await setupOrganization(t);
  const workspace = (
    await request("POST", base + "/workspaces", owner, 201, { name: "Ops" })
  ).data;
  const project = (
    await request(
      "POST",
      `${base}/workspaces/${workspace.id}/projects`,
      owner,
      201,
      {
        name: "Website Revamp",
      },
    )
  ).data;
  const milestones = `${base}/projects/${project.id}/milestones`;

  await t.test("managers create, members read only", async () => {
    await request("POST", milestones, member, 403, {
      name: "UI Design Completed",
    });
    await request("POST", milestones, owner, 400, { name: "x" });
    const created = await request("POST", milestones, owner, 201, {
      name: "UI Design Completed",
      dueDate: "2027-03-01",
    });
    assert.equal(created.data.status, "NOT_STARTED");
    await request("POST", milestones, owner, 201, {
      name: "Testing Completed",
    });
    const list = await request("GET", milestones, member, 200);
    assert.equal(list.pagination.total, 2);
    assert.equal(list.data[0].name, "UI Design Completed");
    assert.deepEqual(list.data[0].progress, {
      totalTasks: 0,
      doneTasks: 0,
      percent: 0,
    });
    await request("GET", milestones, outsider, 404);
    await request(
      "GET",
      `${other}/projects/${project.id}/milestones`,
      outsider,
      404,
    );
  });

  await t.test("update status and delete", async () => {
    const list = await request(
      "GET",
      milestones + "?status=NOT_STARTED",
      owner,
      200,
    );
    const id = list.data[0].id;
    const updated = await request("PATCH", `${milestones}/${id}`, owner, 200, {
      status: "IN_PROGRESS",
    });
    assert.equal(updated.data.status, "IN_PROGRESS");
    await request("PATCH", `${milestones}/${id}`, owner, 400, {});
    await request("DELETE", `${milestones}/${id}`, member, 403);
    const removed = await request("DELETE", `${milestones}/${id}`, owner, 200);
    assert.equal(removed.data.detachedTasks, 0);
    await request("GET", `${milestones}/${id}`, owner, 404);
  });
});
