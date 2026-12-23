import { Router } from "express";
import { requireOrgRole } from "../auth/orgAuth.middleware";
import { orgRoles } from "../organization/organization.access";
import { attachmentController as controller } from "./attachment.controller";
import { uploadSingleFile } from "./attachment.upload";

// Mounted under /organizations after auth(). Upload: multipart/form-data, field "file".
const router = Router();
const read = requireOrgRole(...orgRoles.read);
const attachments = "/:organizationId/tasks/:taskId/attachments";
const attachment = attachments + "/:attachmentId";

router.post(attachments, read, uploadSingleFile, controller.uploadAttachment);
router.get(attachments, read, controller.listAttachments);
router.get(attachment, read, controller.getAttachment);
router.get(attachment + "/download", read, controller.downloadAttachment);
router.delete(attachment, read, controller.deleteAttachment);

export const attachmentRoutes = router;
