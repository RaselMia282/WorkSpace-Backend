import { Router } from "express";
import { auth } from "../auth/auth.middlewate";
import { organizationController } from "./organization.controller";

const router = Router();
router.use(auth());
router.post("/", organizationController.createOrganization);
router.get("/", organizationController.getMyOrganizations);
router.get("/:organizationId", organizationController.getOrganization);
router.patch("/:organizationId", organizationController.updateOrganization);
router.delete("/:organizationId", organizationController.deleteOrganization);
router.post(
  "/:organizationId/transfer-owner",
  organizationController.transferOwnership,
);

export const organizationRoutes = router;
