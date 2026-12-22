import { Router } from "express";
import { auth } from "../auth/auth.middlewate";
import { requireOrgRole } from "../auth/orgAuth.middleware";
import { orgRoles } from "../organization/organization.access";
import { organizationInvitationController as controller } from "./organizationInvitation.controller";

const router = Router();
const invitations = "/:organizationId/invitations";
const invitation = invitations + "/:invitationId";
const manage = requireOrgRole(...orgRoles.update);
router.post(invitations, manage, controller.sendInvitation);
router.get(invitations, manage, controller.listInvitations);
router.post(invitation + "/resend", manage, controller.resendInvitation);
router.delete(invitation, manage, controller.revokeInvitation);
export const organizationInvitationRoutes = router;

// The recipient authenticates before joining an organization.
export const invitationRoutes = Router();
invitationRoutes.post("/accept", auth(), controller.acceptInvitation);
