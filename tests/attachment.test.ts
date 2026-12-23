import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { setupOrganization } from "./organization.fixture";

// Keep test uploads out of the project folder.
process.env.UPLOAD_DIR = mkdtempSync(path.join(tmpdir(), "workspace-uploads-"));
process.env.STORAGE_DRIVER = "local";

test("Attachments", async (t) => {
  const {
    url,
    prisma,
    request,
    base,
    other,
    owner,
    member,
    outsider,
    user,
    organizationId,
  } = await setupOrganization(t);
  const workspace = (
    await request("POST", base + "/workspaces", owner, 201, { name: "Docs" })
  ).data;
  const project = (
    await request(
      "POST",
      `${base}/workspaces/${workspace.id}/projects`,
      owner,
      201,
      { name: "Handbook" },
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
      title: "Spec",
    })
  ).data;
  const attachments = `${base}/tasks/${task.id}/attachments`;

  const upload = async (
    actor: { token: string },
    name: string,
    type: string,
    body: Buffer | string,
    path_ = attachments,
  ) => {
    const form = new FormData();
    form.append("file", new Blob([body], { type }), name);
    const response = await fetch(url + path_, {
      method: "POST",
      headers: { Authorization: "Bearer " + actor.token },
      body: form,
    });
    return { status: response.status, body: await response.json() };
  };

  await t.test("upload validates permission, type and size", async () => {
    assert.equal(
      (await upload(viewer, "a.pdf", "application/pdf", "%PDF-1.4")).status,
      403,
    );
    assert.equal(
      (await upload(outsider, "a.pdf", "application/pdf", "%PDF-1.4")).status,
      404,
    );
    assert.equal(
      (await upload(member, "x.svg", "image/svg+xml", "<svg/>")).body.code,
      "UNSUPPORTED_FILE_TYPE",
    );
    assert.equal(
      (await upload(member, "fake.png", "application/pdf", "x")).status,
      415,
    );
    const big = await upload(
      member,
      "big.txt",
      "text/plain",
      Buffer.alloc(11 * 1024 * 1024),
    );
    assert.equal(big.status, 413);
    assert.equal(big.body.code, "FILE_TOO_LARGE");
    const empty = await fetch(url + attachments, {
      method: "POST",
      headers: { Authorization: "Bearer " + member.token },
      body: new FormData(),
    });
    assert.equal(empty.status, 400);
  });

  await t.test("upload, list, download and delete", async () => {
    const created = await upload(
      member,
      "../../notes.txt",
      "text/plain",
      "hello world",
    );
    assert.equal(created.status, 201);
    assert.equal(created.body.data.fileName, "notes.txt");
    assert.equal(created.body.data.fileSize, 11);
    assert.equal(created.body.data.storage, "local");
    const id = created.body.data.id;
    const row = await prisma.attachment.findUniqueOrThrow({ where: { id } });
    const filePath = path.join(
      process.env.UPLOAD_DIR!,
      row.fileUrl.slice("local:".length),
    );
    assert.ok(existsSync(filePath));

    const list = await request("GET", attachments, viewer, 200);
    assert.equal(list.pagination.total, 1);
    const download = await fetch(url + `${attachments}/${id}/download`, {
      headers: { Authorization: "Bearer " + viewer.token },
    });
    assert.equal(download.status, 200);
    assert.equal(await download.text(), "hello world");
    assert.match(
      download.headers.get("content-disposition") ?? "",
      /notes\.txt/,
    );
    const denied = await fetch(
      url + `${other}/tasks/${task.id}/attachments/${id}/download`,
      {
        headers: { Authorization: "Bearer " + outsider.token },
      },
    );
    assert.equal(denied.status, 404);

    await request("DELETE", `${attachments}/${id}`, viewer, 403);
    await request("DELETE", `${attachments}/${id}`, owner, 200);
    assert.ok(!existsSync(filePath), "file removed from storage");
    await request("GET", `${attachments}/${id}`, member, 404);
  });
});
