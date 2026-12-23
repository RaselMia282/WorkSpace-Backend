import assert from "node:assert/strict";
import { test } from "node:test";
import { setupOrganization } from "./organization.fixture";

test("Tasks, assignees and Kanban board", async (t) => {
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
    await request("POST", base + "/workspaces", owner, 201, { name: "Product" })
  ).data;
  const project = (
    await request(
      "POST",
      `${base}/workspaces/${workspace.id}/projects`,
      owner,
      201,
      { name: "Payments" },
    )
  ).data;
  const tasks = `${base}/projects/${project.id}/tasks`;
  const taskPath = (id: string) => `${base}/tasks/${id}`;
  // member contributes, viewer only reads, admin is an org admin without project membership.
  const viewer = await user("Viewer");
  await prisma.organizationMember.create({
    data: { organizationId, userId: viewer.id, role: "MEMBER" },
  });
  await request("POST", `${base}/projects/${project.id}/members`, owner, 201, {
    userId: member.id,
  });
  await request("POST", `${base}/projects/${project.id}/members`, owner, 201, {
    userId: viewer.id,
    role: "VIEWER",
  });
  const milestone = (
    await request(
      "POST",
      `${base}/projects/${project.id}/milestones`,
      owner,
      201,
      { name: "Beta" },
    )
  ).data;

  let first = "";
  let second = "";
  let third = "";

  await t.test(
    "create validates access, milestone, assignees and dates",
    async () => {
      await request("POST", tasks, viewer, 403, { title: "Viewer task" });
      await request("POST", tasks, outsider, 404, { title: "Outsider task" });
      await request("POST", tasks, member, 400, { title: "" });
      await request("POST", tasks, member, 400, {
        title: "Dates",
        startDate: "2027-02-02",
        dueDate: "2027-01-01",
      });
      await request("POST", tasks, member, 400, {
        title: "Bad assignee",
        assigneeIds: [viewer.id],
      });
      await request("POST", tasks, member, 400, {
        title: "Cross org",
        assigneeIds: [outsider.id],
      });
      const created = await request("POST", tasks, member, 201, {
        title: "Design checkout",
        priority: "HIGH",
        milestoneId: milestone.id,
        assigneeIds: [member.id, owner.id],
        dueDate: new Date(Date.now() + 6 * 3600 * 1000).toISOString(),
      });
      assert.equal(created.data.status, "TODO");
      assert.equal(created.data.position, 0);
      assert.equal(created.data.assignees.length, 2);
      assert.equal(created.data.milestone.id, milestone.id);
      first = created.data.id;
      second = (
        await request("POST", tasks, member, 201, { title: "Build API" })
      ).data.id;
      third = (
        await request("POST", tasks, owner, 201, {
          title: "Write tests",
          priority: "LOW",
        })
      ).data.id;
      const positions = await prisma.task.findMany({
        where: { id: { in: [first, second, third] } },
        orderBy: { position: "asc" },
        select: { id: true, position: true },
      });
      assert.deepEqual(
        positions.map((p) => p.id),
        [first, second, third],
      );
      const assigned = await prisma.notification.findMany({
        where: { userId: owner.id, type: "TASK_ASSIGNED", entityId: first },
      });
      assert.equal(assigned.length, 1);
      const selfNotified = await prisma.notification.count({
        where: { userId: member.id, type: "TASK_ASSIGNED", entityId: first },
      });
      assert.equal(selfNotified, 0, "actor is not notified");
    },
  );

  await t.test("tenant isolation for task routes", async () => {
    await request("GET", taskPath(first), outsider, 404);
    await request("GET", `${other}/tasks/${first}`, outsider, 404);
    await request("PATCH", `${other}/tasks/${first}`, outsider, 404, {
      title: "Hacked",
    });
    const otherWs = (
      await request("POST", other + "/workspaces", outsider, 201, {
        name: "Other ws",
      })
    ).data;
    const otherProject = (
      await request(
        "POST",
        `${other}/workspaces/${otherWs.id}/projects`,
        outsider,
        201,
        { name: "Other project" },
      )
    ).data;
    await request(
      "POST",
      `${base}/projects/${otherProject.id}/tasks`,
      owner,
      404,
      { title: "x" },
    );
    await request("POST", tasks, owner, 400, {
      title: "Foreign parent",
      parentTaskId: otherProject.id,
    });
  });

  await t.test("list filters and board", async () => {
    const high = await request(
      "GET",
      `${tasks}?priority=HIGH,URGENT`,
      viewer,
      200,
    );
    assert.deepEqual(
      high.data.map((x: { id: string }) => x.id),
      [first],
    );
    const mine = await request("GET", `${tasks}?assigneeId=me`, owner, 200);
    assert.equal(mine.pagination.total, 1);
    const search = await request("GET", `${tasks}?search=api`, member, 200);
    assert.equal(search.data[0].id, second);
    const byPriority = await request(
      "GET",
      `${tasks}?sortBy=priority&sortOrder=desc`,
      member,
      200,
    );
    assert.equal(byPriority.data[0].priority, "HIGH");
    const board = await request(
      "GET",
      `${base}/projects/${project.id}/board`,
      viewer,
      200,
    );
    assert.equal(board.data.columns.length, 6);
    const todo = board.data.columns.find(
      (c: { status: string }) => c.status === "TODO",
    );
    assert.deepEqual(
      todo.tasks.map((x: { id: string }) => x.id),
      [first, second, third],
    );
    assert.equal(board.data.permissions.canContribute, false);
  });

  await t.test("kanban move reorders within and across columns", async () => {
    await request("PATCH", `${taskPath(third)}/move`, viewer, 403, {
      position: 0,
    });
    await request("PATCH", `${taskPath(third)}/move`, member, 200, {
      position: 0,
    });
    let board = await request(
      "GET",
      `${base}/projects/${project.id}/board`,
      member,
      200,
    );
    let todo = board.data.columns.find(
      (c: { status: string }) => c.status === "TODO",
    );
    assert.deepEqual(
      todo.tasks.map((x: { id: string }) => x.id),
      [third, first, second],
    );
    await request("PATCH", `${taskPath(second)}/move`, member, 200, {
      status: "IN_PROGRESS",
      position: 5,
    });
    board = await request(
      "GET",
      `${base}/projects/${project.id}/board`,
      member,
      200,
    );
    todo = board.data.columns.find(
      (c: { status: string }) => c.status === "TODO",
    );
    const doing = board.data.columns.find(
      (c: { status: string }) => c.status === "IN_PROGRESS",
    );
    assert.deepEqual(
      todo.tasks.map((x: { id: string }) => x.id),
      [third, first],
    );
    assert.deepEqual(
      doing.tasks.map((x: { id: string }) => [x.id, x.position]),
      [[second, 0]],
    );
  });

  await t.test("status transitions are validated", async () => {
    await request("PATCH", taskPath(third), member, 200, { status: "BACKLOG" });
    const invalid = await request("PATCH", taskPath(third), member, 409, {
      status: "DONE",
    });
    assert.equal(invalid.code, "INVALID_STATUS_TRANSITION");
    await request("PATCH", `${taskPath(third)}/move`, member, 409, {
      status: "DONE",
      position: 0,
    });
    const done = await request("PATCH", taskPath(second), member, 200, {
      status: "DONE",
    });
    assert.ok(done.data.completedAt);
    const reopened = await request("PATCH", taskPath(second), member, 200, {
      status: "IN_PROGRESS",
    });
    assert.equal(reopened.data.completedAt, null);
    const watcherNote = await prisma.notification.count({
      where: { userId: owner.id, type: "TASK_UPDATED", entityId: second },
    });
    assert.equal(watcherNote, 0, "owner is not a watcher of second");
    assert.equal(
      await prisma.notification.count({
        where: { userId: owner.id, type: "TASK_UPDATED", entityId: third },
      }),
      1,
      "creator of third is told about its status change",
    );
    await request("PATCH", taskPath(first), member, 200, {
      status: "IN_PROGRESS",
    });
    assert.ok(
      (await prisma.notification.count({
        where: { userId: owner.id, type: "TASK_UPDATED", entityId: first },
      })) >= 1,
    );
  });

  await t.test(
    "subtasks are one level deep and block DONE on the parent",
    async () => {
      const sub = await request("POST", tasks, member, 201, {
        title: "Sub A",
        parentTaskId: first,
      });
      await request("POST", tasks, member, 400, {
        title: "Sub of sub",
        parentTaskId: sub.data.id,
      });
      await request("PATCH", taskPath(first), member, 400, {
        parentTaskId: second,
      });
      await request("PATCH", taskPath(first), member, 400, {
        parentTaskId: first,
      });
      const blocked = await request("PATCH", taskPath(first), member, 409, {
        status: "DONE",
      });
      assert.equal(blocked.code, "SUBTASKS_INCOMPLETE");
      await request("PATCH", taskPath(sub.data.id), member, 200, {
        status: "DONE",
      });
      await request("PATCH", taskPath(first), member, 200, { status: "DONE" });
      const subtasks = await request(
        "GET",
        `${taskPath(first)}/subtasks`,
        viewer,
        200,
      );
      assert.equal(subtasks.pagination.total, 1);
      const detail = await request("GET", taskPath(first), viewer, 200);
      assert.equal(detail.data.subtasks.length, 1);
      assert.equal(detail.data._count.subtasks, 1);
      const ms = await request(
        "GET",
        `${base}/projects/${project.id}/milestones/${milestone.id}`,
        member,
        200,
      );
      assert.deepEqual(ms.data.progress, {
        totalTasks: 1,
        doneTasks: 1,
        percent: 100,
      });
    },
  );

  await t.test("assignees endpoints", async () => {
    const path = `${taskPath(second)}/assignees`;
    await request("POST", path, viewer, 403, { userIds: [member.id] });
    await request("POST", path, member, 400, { userIds: [admin.id] });
    const result = await request("POST", path, member, 200, {
      userIds: [member.id, owner.id],
    });
    assert.deepEqual(result.data.added.sort(), [member.id, owner.id].sort());
    const again = await request("POST", path, member, 200, {
      userIds: [owner.id],
    });
    assert.deepEqual(again.data.added, []);
    assert.equal((await request("GET", path, viewer, 200)).data.length, 2);
    await request("DELETE", `${path}/${owner.id}`, member, 200);
    await request("DELETE", `${path}/${owner.id}`, member, 404);
    const my = await request("GET", `${base}/tasks/my`, member, 200);
    assert.ok(my.data.some((x: { id: string }) => x.id === second));
    assert.ok(
      !my.data.some((x: { id: string }) => x.id === first),
      "DONE hidden by default",
    );
  });

  await t.test("archive and restore", async () => {
    await request("DELETE", taskPath(third), member, 403);
    await request("DELETE", taskPath(first), member, 200);
    const sub = await prisma.task.findFirstOrThrow({
      where: { parentTaskId: first },
    });
    assert.ok(sub.archivedAt, "subtasks archived with parent");
    await request("PATCH", taskPath(first), member, 409, {
      title: "Edit archived",
    });
    await request("POST", `${taskPath(sub.id)}/restore`, member, 409);
    await request("POST", `${taskPath(first)}/restore`, member, 200);
    const list = await request(
      "GET",
      `${tasks}?includeArchived=true&limit=100`,
      member,
      200,
    );
    assert.ok(list.pagination.total >= 4);
  });

  await t.test("deadline reminders run once per day", async () => {
    const { runDeadlineReminders } =
      await import("../src/jobs/deadlineReminder.job");
    const soon = new Date(Date.now() + 3600 * 1000);
    await prisma.task.update({
      where: { id: second },
      data: { dueDate: soon },
    });
    await runDeadlineReminders();
    await runDeadlineReminders();
    const reminders = await prisma.notification.count({
      where: { type: "TASK_DEADLINE", entityId: second, userId: member.id },
    });
    assert.equal(reminders, 1);
  });

  await t.test("activity log covers task changes", async () => {
    const activity = await request(
      "GET",
      `${base}/projects/${project.id}/activity?limit=100`,
      member,
      200,
    );
    const actions = new Set(
      activity.data.map((a: { action: string }) => a.action),
    );
    for (const action of [
      "task.created",
      "task.moved",
      "task.status_changed",
      "task.assigned",
      "task.archived",
    ]) {
      assert.ok(actions.has(action), action);
    }
  });
});
