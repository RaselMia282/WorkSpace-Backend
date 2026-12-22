import { Router } from "express";
import { requireOrgRole } from "../auth/orgAuth.middleware";
import { orgRoles } from "../organization/organization.access";
import { organizationMemberController as controller } from "./organizationMember.controller";

const router = Router();
const members = "/:organizationId/members";
const member = members + "/:memberId";

router.get(members, requireOrgRole(...orgRoles.read), controller.listMembers);
router.get(member, requireOrgRole(...orgRoles.read), controller.getMember);
router.patch(
  member + "/role",
  requireOrgRole(...orgRoles.ownerOnly),
  controller.changeRole,
);
router.patch(
  member + "/status",
  requireOrgRole(...orgRoles.update),
  controller.changeStatus,
);
router.delete(
  member,
  requireOrgRole(...orgRoles.update),
  controller.removeMember,
);
router.post(
  "/:organizationId/leave",
  requireOrgRole(...orgRoles.read),
  controller.leaveOrganization,
);

export const organizationMemberRoutes = router;
