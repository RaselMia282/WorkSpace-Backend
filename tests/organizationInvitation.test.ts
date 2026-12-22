import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { test } from "node:test";
import { setupOrganization } from "./organization.fixture";

test("Organization invitations", async (t) => {
  const {
    prisma,
    request,
    user,
    organizationId,
    base,
    other,
    owner,
    admin,
    member,
    outsider,
  } = await setupOrganization(t);
  const { transporter } = await import("../src/lib/nodemailer");
  const mail = new Map<string, string>();
  let failMail = false;
  t.mock.method(
    transporter,
    "sendMail",
    async ({ to, text }: { to: string; text: string }) => {
      if (failMail) throw new Error("Test transport failed");
      const token = text
        .split("\n")
        .find((line) => /^[A-Za-z0-9_-]{43}$/.test(line));
      assert.ok(token);
      mail.set(to, token);
      return { accepted: [to] };
    },
  );
  const invites = base + "/invitations";
  const accept = "/invitations/accept";
  const recipient = await user("Recipient");
  const payload = { email: recipient.email, role: "MEMBER" };
  const inviteFor = async (email: string, role = "MEMBER") => {
    const { data } = await request("POST", invites, owner, 201, {
      email,
      role,
    });
    assert.ok(!("token" in data || "tokenHash" in data));
    return data;
  };

  await t.test(
    "send, list and resend enforce role, email and organization scope",
    async () => {
      await request("POST", invites, null, 401, payload);
      await request("POST", invites, member, 403, payload);
      await request("GET", invites, member, 403);
      await request("POST", invites, outsider, 404, payload);
      await request("POST", invites, admin, 403, { ...payload, role: "ADMIN" });
      await request("POST", invites, owner, 400, { ...payload, role: "OWNER" });
      await request("POST", invites, owner, 400, { ...payload, email: "bad" });
      await request("POST", invites, owner, 409, {
        ...payload,
        email: member.email,
      });
      const sent = await request("POST", invites, admin, 201, {
        ...payload,
        email: " " + recipient.email.toUpperCase() + " ",
      });
      const invite = sent.data;
      assert.equal(invite.email, recipient.email);
      const token = mail.get(recipient.email)!;
      assert.ok(token);
      const stored = await prisma.organizationInvitation.findUniqueOrThrow({
        where: { id: invite.id },
      });
      assert.equal(
        stored.tokenHash,
        createHash("sha256").update(token).digest("hex"),
      );
      assert.ok(!JSON.stringify(sent).includes(token));
      assert.ok(!JSON.stringify(sent).includes(stored.tokenHash));
      await request("POST", invites, owner, 409, payload);
      await request("GET", base, recipient, 404);
      const list = await request("GET", invites + "?limit=1", admin, 200);
      assert.deepEqual(list.pagination, {
        page: 1,
        limit: 1,
        total: 1,
        totalPages: 1,
      });
      assert.ok(!("tokenHash" in list.data[0]));
      const path = invites + "/" + invite.id;
      await request(
        "DELETE",
        other + "/invitations/" + invite.id,
        outsider,
        404,
      );
      await request(
        "POST",
        other + "/invitations/" + invite.id + "/resend",
        outsider,
        404,
      );
      await request("POST", accept, outsider, 403, { token });
      await request("POST", accept, null, 401, { token });
      await request("POST", accept, recipient, 400, { token, role: "ADMIN" });
      await request("POST", path + "/resend", owner, 200);
      const replacement = mail.get(recipient.email)!;
      assert.notEqual(replacement, token);
      await request("POST", accept, recipient, 400, { token });
      const results = await Promise.all(
        [1, 2].map(() =>
          request("POST", accept, recipient, [200, 400, 409], {
            token: replacement,
          }),
        ),
      );
      assert.equal(results.filter((r) => r.success).length, 1);
      const joined = results.find((r) => r.success).data;
      assert.equal(joined.userId, recipient.id);
      assert.equal(joined.organizationId, organizationId);
      assert.equal(joined.role, "MEMBER");
      assert.equal(joined.status, "ACTIVE");
      await request("GET", base, recipient, 200);
      await request("POST", accept, recipient, 400, { token: replacement });
      await request("DELETE", path, admin, 409);
      await request("POST", path + "/resend", admin, 409);
    },
  );

  await t.test(
    "expired and revoked invitations cannot be accepted",
    async () => {
      const guest = await user("Guest");
      const expired = await inviteFor(guest.email);
      const expiredToken = mail.get(guest.email);
      await prisma.organizationInvitation.update({
        where: { id: expired.id },
        data: { expiresAt: new Date(0) },
      });
      await request("POST", accept, guest, 400, { token: expiredToken });
      const fresh = await inviteFor(guest.email);
      const token = mail.get(guest.email);
      const path = invites + "/" + fresh.id;
      await request("DELETE", path, admin, 200);
      await request("POST", accept, guest, 400, { token });
      await request("POST", path + "/resend", admin, 409);
      await request("GET", base, guest, 404);
    },
  );

  await t.test(
    "rejoining reuses a removed membership but cannot bypass suspension",
    async () => {
      const row = await prisma.organizationMember.findUniqueOrThrow({
        where: {
          organizationId_userId: { organizationId, userId: recipient.id },
        },
      });
      const path = base + "/members/" + row.id;
      await request("PATCH", path + "/status", admin, 200, {
        status: "SUSPENDED",
      });
      await request("POST", invites, owner, 409, payload);
      await request("DELETE", path, owner, 200);
      const invite = await inviteFor(recipient.email, "ADMIN");
      await request("POST", invites + "/" + invite.id + "/resend", admin, 403);
      await request("DELETE", invites + "/" + invite.id, admin, 403);
      const accepted = await request("POST", accept, recipient, 200, {
        token: mail.get(recipient.email),
      });
      assert.equal(accepted.data.id, row.id);
      assert.equal(accepted.data.role, "ADMIN");
      await request("GET", invites, recipient, 200);
    },
  );

  await t.test(
    "a failed delivery allows retry and failed resend keeps the earlier code",
    async () => {
      const guest = await user("Delivery");
      failMail = true;
      await request("POST", invites, owner, 502, {
        email: guest.email,
        role: "MEMBER",
      });
      failMail = false;
      const sent = await inviteFor(guest.email);
      const token = mail.get(guest.email);
      failMail = true;
      await request("POST", invites + "/" + sent.id + "/resend", owner, 502);
      failMail = false;
      await request("POST", accept, guest, 200, { token });
    },
  );

  await t.test(
    "joining requires a verified address and invitations are independent across organizations",
    async () => {
      const guest = await user("Unverified");
      await prisma.user.update({
        where: { id: guest.id },
        data: { emailVerifiedAt: null },
      });
      await inviteFor(guest.email);
      const first = mail.get(guest.email);
      await request("POST", accept, guest, 403, { token: first });
      await request("POST", other + "/invitations", outsider, 201, {
        email: guest.email,
        role: "MEMBER",
      });
      const second = mail.get(guest.email);
      await prisma.user.update({
        where: { id: guest.id },
        data: { emailVerifiedAt: new Date() },
      });
      await request("POST", accept, guest, 200, { token: first });
      await request("GET", other, guest, 404);
      await request("POST", accept, guest, 200, { token: second });
      await request("GET", other, guest, 200);
    },
  );

  await t.test(
    "only one concurrent invitation is sent and deleted organizations reject joins",
    async () => {
      const email = randomUUID() + "@example.org";
      const requests = await Promise.all(
        [1, 2].map(() =>
          request("POST", invites, owner, [201, 409], {
            email,
            role: "MEMBER",
          }),
        ),
      );
      assert.equal(requests.filter((r) => r.success).length, 1);
      const guest = await user("Late");
      await inviteFor(guest.email);
      const token = mail.get(guest.email);
      await request("DELETE", base, owner, 200);
      await request("POST", accept, guest, 400, { token });
      await request("GET", invites, owner, 404);
    },
  );
});
