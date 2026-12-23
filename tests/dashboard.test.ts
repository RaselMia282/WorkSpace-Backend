import assert from "node:assert/strict";
import { test } from "node:test";
import { setupOrganization } from "./organization.fixture";

test("Dashboard and analytics", async (t) => {
  const { request, base, other, owner, member, outsider } =
    await setupOrganization(t);
  const workspace = (
    await request("POST", base + "/workspaces", owner, 201, {
      name: "Delivery",
    })
  ).data;
  const projects = `${base}/workspaces/${workspace.id}/projects`;
  const open = (
    await request("POST", projects, owner, 201, {
      name: "Open Project",
      dueDate: "2020-01-01",
    })
  ).data;
  const secret = (
    await request("POST", projects, owner, 201, {
      name: "Secret",
      visibility: "PRIVATE",
    })
  ).data;
  await request("POST", `${base}/projects/${open.id}/members`, owner, 201, {
    userId: member.id,
  });
  const yesterday = new Date(Date.now() - 86400000).toISOString();
  const soon = new Date(Date.now() + 2 * 86400000).toISOString();
  await request("POST", `${base}/projects/${open.id}/tasks`, owner, 201, {
    title: "Late",
    dueDate: yesterday,
    priority: "URGENT",
    assigneeIds: [member.id],
  });
  await request("POST", `${base}/projects/${open.id}/tasks`, owner, 201, {
    title: "Soon",
    dueDate: soon,
    assigneeIds: [member.id],
  });
  await request("POST", `${base}/projects/${open.id}/tasks`, owner, 201, {
    title: "Finished",
    status: "DONE",
  });
  await request("POST", `${base}/projects/${secret.id}/tasks`, owner, 201, {
    title: "Hidden",
  });

  await t.test("dashboard counts only visible projects", async () => {
    const asMember = (await request("GET", base + "/dashboard", member, 200))
      .data;
    assert.equal(asMember.totals.projects, 1);
    assert.equal(asMember.totals.tasks, 3);
    assert.equal(asMember.totals.overdueTasks, 1);
    assert.equal(asMember.totals.completionRate, 33);
    assert.equal(asMember.tasksByPriority.URGENT, 1);
    assert.deepEqual(asMember.myTasks, {
      open: 2,
      overdue: 1,
      dueThisWeek: 1,
      completedThisWeek: 0,
    });
    assert.equal(asMember.upcomingDeadlines[0].title, "Soon");
    assert.equal(asMember.trend.created.length, 14);
    assert.equal(asMember.trend.created.at(-1).count, 3);
    assert.equal(asMember.trend.completed.at(-1).count, 1);
    assert.ok(
      asMember.recentActivity.every(
        (a: { entityId: string; metadata: { projectId?: string } }) =>
          a.entityId !== secret.id && a.metadata?.projectId !== secret.id,
      ),
    );
    const asOwner = (await request("GET", base + "/dashboard", owner, 200))
      .data;
    assert.equal(asOwner.totals.projects, 2);
    assert.equal(asOwner.totals.tasks, 4);
    await request("GET", base + "/dashboard", outsider, 404);
    await request("GET", other + "/dashboard", member, 404);
  });

  await t.test("project analytics and report", async () => {
    const analytics = (
      await request("GET", `${base}/projects/${open.id}/analytics`, member, 200)
    ).data;
    assert.equal(analytics.summary.totalTasks, 3);
    assert.equal(analytics.summary.unassignedOpenTasks, 0);
    assert.equal(analytics.workload[0].user.id, member.id);
    assert.equal(analytics.workload[0].open, 2);
    assert.equal(analytics.workload[0].overdue, 1);
    assert.equal(analytics.weekly.length, 8);
    await request(
      "GET",
      `${base}/projects/${secret.id}/analytics`,
      member,
      404,
    );
    const report = await request(
      "GET",
      base + "/reports/projects",
      member,
      200,
    );
    assert.equal(report.pagination.total, 1);
    assert.equal(report.data[0].completionRate, 33);
    assert.equal(report.data[0].overdueTasks, 1);
    assert.equal(report.data[0].isOverdue, true);
  });
});
