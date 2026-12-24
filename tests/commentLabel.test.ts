import assert from "node:assert/strict";
import { test } from "node:test";
import { setupOrganization } from "./organization.fixture";

test("Comments and labels", async (t) => {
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
    await request("POST", base + "/workspaces", owner, 201, { name: "Design" })
  ).data;
  const project = (
    await request(
      "POST",
      `${base}/workspaces/${workspace.id}/projects`,
      owner,
      201,
      { name: "Brand" },
    )
  ).data;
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
  const task = (
    await request("POST", `${base}/projects/${project.id}/tasks`, owner, 201, {
      title: "Logo",
      assigneeIds: [member.id],
    })
  ).data;
  const comments = `${base}/tasks/${task.id}/comments`;

  await t.test(
    "comments: contributors write, authors edit, managers moderate",
    async () => {
      await request("POST", comments, viewer, 403, {
        content: "Viewer says hi",
      });
      await request("POST", comments, member, 400, { content: "   " });
      await request("POST", comments, outsider, 404, { content: "x" });
      const mine = await request("POST", comments, member, 201, {
        content: "First draft uploaded",
      });
      const notified = await prisma.notification.count({
        where: { userId: owner.id, type: "TASK_COMMENTED", entityId: task.id },
      });
      assert.equal(notified, 1);
      await request("PATCH", `${comments}/${mine.data.id}`, owner, 403, {
        content: "Edited by owner",
      });
      const edited = await request(
        "PATCH",
        `${comments}/${mine.data.id}`,
        member,
        200,
        { content: "Second draft" },
      );
      assert.ok(edited.data.editedAt);
      const ownerComment = await request("POST", comments, owner, 201, {
        content: "Looks good",
      });
      await request(
        "DELETE",
        `${comments}/${ownerComment.data.id}`,
        member,
        403,
      );
      await request("DELETE", `${comments}/${mine.data.id}`, owner, 200);
      const list = await request("GET", comments, viewer, 200);
      assert.equal(list.pagination.total, 1);
      assert.equal(list.data[0].content, "Looks good");
      const deleted = await prisma.taskComment.findUniqueOrThrow({
        where: { id: mine.data.id },
      });
      assert.ok(deleted.deletedAt, "soft deleted");
      const detail = await request(
        "GET",
        `${base}/tasks/${task.id}`,
        member,
        200,
      );
      assert.equal(detail.data._count.comments, 1);
    },
  );

  await t.test(
    "labels: unique per organization, creator or admin manages",
    async () => {
      const bug = await request("POST", base + "/labels", member, 201, {
        name: "Bug",
        color: "#ff0000",
      });
      assert.equal(bug.data.color, "#FF0000");
      await request("POST", base + "/labels", owner, 409, {
        name: "bug",
        color: "#00FF00",
      });
      await request("POST", base + "/labels", owner, 400, {
        name: "Feature",
        color: "green",
      });
      await request("POST", base + "/labels", outsider, 404, {
        name: "X",
        color: "#000000",
      });
      const feature = await request("POST", base + "/labels", owner, 201, {
        name: "Feature",
        color: "#00AA00",
      });
      await request("PATCH", `${base}/labels/${feature.data.id}`, member, 403, {
        color: "#111111",
      });
      await request("PATCH", `${base}/labels/${bug.data.id}`, member, 200, {
        color: "#EE0000",
      });
      await request("PATCH", `${base}/labels/${bug.data.id}`, admin, 409, {
        name: "FEATURE",
      });
      const otherLabel = await request(
        "POST",
        other + "/labels",
        outsider,
        201,
        { name: "Bug", color: "#ff0000" },
      );
      const list = await request("GET", base + "/labels", member, 200);
      assert.equal(list.pagination.total, 2);

      const taskLabels = `${base}/tasks/${task.id}/labels`;
      await request("POST", taskLabels, viewer, 403, {
        labelIds: [bug.data.id],
      });
      await request("POST", taskLabels, member, 400, {
        labelIds: [otherLabel.data.id],
      });
      const attached = await request("POST", taskLabels, member, 200, {
        labelIds: [bug.data.id, feature.data.id],
      });
      assert.equal(attached.data.length, 2);
      await request("POST", taskLabels, member, 200, {
        labelIds: [bug.data.id],
      });
      const filtered = await request(
        "GET",
        `${base}/projects/${project.id}/tasks?labelId=${bug.data.id}`,
        viewer,
        200,
      );
      assert.equal(filtered.pagination.total, 1);
      assert.equal(filtered.data[0].labels.length, 2);
      await request("DELETE", `${taskLabels}/${feature.data.id}`, member, 200);
      await request("DELETE", `${taskLabels}/${feature.data.id}`, member, 404);

      const withLabels = await request(
        "POST",
        `${base}/projects/${project.id}/tasks`,
        member,
        201,
        {
          title: "Icons",
          labelIds: [feature.data.id],
        },
      );
      assert.deepEqual(
        withLabels.data.labels.map((l: { name: string }) => l.name),
        ["Feature"],
      );
      await request(
        "POST",
        `${base}/projects/${project.id}/tasks`,
        member,
        400,
        {
          title: "Foreign label",
          labelIds: [otherLabel.data.id],
        },
      );

      const removed = await request(
        "DELETE",
        `${base}/labels/${bug.data.id}`,
        admin,
        200,
      );
      assert.equal(removed.data.removedFromTasks, 1);
      assert.equal(
        (await request("GET", taskLabels, member, 200)).data.length,
        0,
      );
    },
  );
});
