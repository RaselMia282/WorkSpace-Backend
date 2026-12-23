import { Router } from "express";
import { requireOrgRole } from "../auth/orgAuth.middleware";
import { orgRoles } from "../organization/organization.access";
import { projectMemberController as controller } from "./projectMember.controller";

// Mounted under /organizations after auth().
const router = Router();
const read = requireOrgRole(...orgRoles.read);
const members = "/:organizationId/projects/:projectId/members";
const member = members + "/:memberId";

router.get(members, read, controller.listMembers);
router.post(members, read, controller.addMember);
router.patch(member, read, controller.updateMember);
router.delete(member, read, controller.removeMember);

export const projectMemberRoutes = router;
