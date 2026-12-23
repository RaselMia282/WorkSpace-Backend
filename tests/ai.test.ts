import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { test } from "node:test";
import { setupOrganization } from "./organization.fixture";

// A fake OpenRouter endpoint: the next reply is set per test.
let nextReply = "";
const fake = createServer((req, res) => {
  req.resume();
  req.on("end", () => {
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        model: "fake/model",
        choices: [{ message: { content: nextReply } }],
      }),
    );
  });
});

test("AI features", async (t) => {
  fake.listen(0, "127.0.0.1");
  await once(fake, "listening");
  const address = fake.address();
  assert.ok(address && typeof address !== "string");
  process.env.OPENROUTER_BASE_URL = `http://127.0.0.1:${address.port}`;
  process.env.OPENROUTER_API_KEY = "test-key";
  process.env.AI_RATE_LIMIT_PER_HOUR = "6";
  t.after(() => fake.close());

  const { prisma, request, base, owner, member, outsider } =
    await setupOrganization(t);
  const workspace = (
    await request("POST", base + "/workspaces", owner, 201, { name: "AI" })
  ).data;
  const project = (
    await request(
      "POST",
      `${base}/workspaces/${workspace.id}/projects`,
      owner,
      201,
      { name: "Shop" },
    )
  ).data;
  await request("POST", `${base}/projects/${project.id}/members`, owner, 201, {
    userId: member.id,
  });
  const ai = base + "/ai";

  await t.test(
    "task description via provider, fenced JSON is parsed",
    async () => {
      process.env.AI_PROVIDER = "openrouter";
      nextReply =
        "```json\n" +
        JSON.stringify({
          description: "Build the cart",
          expectedResult: "Users can add items",
          acceptanceCriteria: ["Add item", "Remove item"],
          checklist: ["API", "UI"],
        }) +
        "\n```";
      await request("POST", ai + "/task-description", outsider, 404, {
        projectId: project.id,
        title: "Cart",
      });
      const result = await request(
        "POST",
        ai + "/task-description",
        member,
        200,
        {
          projectId: project.id,
          title: "Shopping cart",
          instructions: "Keep it simple",
        },
      );
      assert.equal(result.data.suggestion.description, "Build the cart");
      assert.equal(result.data.provider, "openrouter");
      assert.equal(result.data.model, "fake/model");
      const row = await prisma.aIGeneration.findUniqueOrThrow({
        where: { id: result.data.generationId },
      });
      assert.equal(row.status, "SUCCESS");
      const tasks = await prisma.task.count({
        where: { projectId: project.id },
      });
      assert.equal(tasks, 0, "suggestions are not saved automatically");
    },
  );

  await t.test("invalid model output is logged as FAILED", async () => {
    nextReply = "Sorry, I cannot help with that.";
    const failed = await request(
      "POST",
      ai + "/task-description",
      member,
      502,
      {
        projectId: project.id,
        title: "Checkout",
      },
    );
    assert.equal(failed.code, "AI_GENERATION_FAILED");
    const row = await prisma.aIGeneration.findFirstOrThrow({
      where: { userId: member.id, status: "FAILED" },
    });
    assert.ok(row.errorMessage);
  });

  await t.test("breakdown, approval and single apply", async () => {
    process.env.AI_PROVIDER = "mock";
    await request("POST", ai + "/project-breakdown", member, 403, {
      projectId: project.id,
      projectName: "Shop",
      projectDescription: "An online shop for books",
      deadline: "2027-06-30",
    });
    await request("POST", ai + "/project-breakdown", owner, 400, {
      projectName: "Shop",
      projectDescription: "short",
      deadline: "2027-06-30",
    });
    const plan = await request("POST", ai + "/project-breakdown", owner, 200, {
      projectId: project.id,
      projectName: "Shop",
      projectDescription: "An online shop for books",
      startDate: "2027-01-01",
      deadline: "2027-06-30",
      teamSize: 4,
    });
    const phases = plan.data.suggestion.phases;
    assert.equal(phases.length, 3);
    // The user edits the plan before approving it.
    phases[0].tasks[0].title = "Interview stakeholders";
    const body = {
      generationId: plan.data.generationId,
      projectId: project.id,
      phases,
    };
    await request("POST", ai + "/project-breakdown/apply", member, 404, body);
    const applied = await request(
      "POST",
      ai + "/project-breakdown/apply",
      owner,
      201,
      body,
    );
    assert.equal(applied.data.tasksCreated, 6);
    assert.equal(applied.data.milestonesCreated.length, 3);
    await request("POST", ai + "/project-breakdown/apply", owner, 409, body);
    const created = await request(
      "GET",
      `${base}/projects/${project.id}/tasks?search=stakeholders`,
      member,
      200,
    );
    assert.equal(created.pagination.total, 1);
    assert.ok(created.data[0].milestone);
  });

  await t.test("history and rate limit", async () => {
    const history = await request(
      "GET",
      ai + "/generations?feature=TASK_DESCRIPTION",
      member,
      200,
    );
    assert.equal(history.data.generations.length, 2);
    assert.equal(history.data.usage.limitPerHour, 6);
    await request(
      "GET",
      `${ai}/generations/${history.data.generations[0].id}`,
      owner,
      404,
    );
    // member used 2 of 6; four more succeed, the seventh is limited.
    for (let i = 0; i < 4; i++) {
      await request("POST", ai + "/task-description", member, 200, {
        projectId: project.id,
        title: "Task " + i,
      });
    }
    const limited = await request(
      "POST",
      ai + "/task-description",
      member,
      429,
      {
        projectId: project.id,
        title: "One more",
      },
    );
    assert.equal(limited.code, "AI_RATE_LIMITED");
  });

  await t.test("missing configuration returns 503", async () => {
    process.env.AI_PROVIDER = "openrouter";
    const { default: config } = await import("../src/config");
    const saved = config.open_router_api_key;
    config.open_router_api_key = "";
    const result = await request("POST", ai + "/task-description", owner, 503, {
      projectId: project.id,
      title: "Anything",
    });
    assert.equal(result.code, "AI_NOT_CONFIGURED");
    config.open_router_api_key = saved;
  });
});
