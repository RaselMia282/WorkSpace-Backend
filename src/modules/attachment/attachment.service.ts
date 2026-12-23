import { Prisma } from "../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { emitToProject } from "../../lib/socket";
import {
  isLocalFile,
  openLocalFile,
  removeFile,
  saveFile,
} from "../../lib/storage";
import { ApiError } from "../../utils/apiError";
import {
  buildPagination,
  type IPagination,
  toSkipTake,
} from "../../utils/pagination";
import { recordActivity } from "../activityLog/activityLog.service";
import { getTaskAccess, withTaskAccess } from "../task/task.access";

const attachmentSelect = {
  id: true,
  organizationId: true,
  taskId: true,
  uploadedById: true,
  fileName: true,
  fileUrl: true,
  mimeType: true,
  fileSize: true,
  createdAt: true,
  uploadedBy: { select: { id: true, name: true, email: true } },
} satisfies Prisma.AttachmentSelect;

type AttachmentRecord = Prisma.AttachmentGetPayload<{
  select: typeof attachmentSelect;
}>;

// BigInt is not JSON serializable; local storage keys stay internal.
const present = (attachment: AttachmentRecord) => {
  const { fileUrl, fileSize, ...rest } = attachment;
  const downloadUrl = `/api/v1/organizations/${attachment.organizationId}/tasks/${attachment.taskId}/attachments/${attachment.id}/download`;
  return {
    ...rest,
    fileSize: Number(fileSize),
    storage: isLocalFile(fileUrl) ? "local" : "cloud",
    fileUrl: isLocalFile(fileUrl) ? downloadUrl : fileUrl,
    downloadUrl,
  };
};

const attachmentNotFound = () =>
  new ApiError(404, "ATTACHMENT_NOT_FOUND", "Attachment not found");

// Strip path parts and control characters from the client file name.
const safeFileName = (name: string) =>
  name
    .replace(/^.*[\\/]/, "")
    .replace(/[\u0000-\u001f\u007f"]/g, "")
    .slice(0, 255) || "file";

const uploadAttachment = async (
  userId: string,
  organizationId: string,
  taskId: string,
  file: Express.Multer.File,
) => {
  // Check access before writing bytes to storage.
  const { task, access } = await getTaskAccess(
    prisma,
    userId,
    organizationId,
    taskId,
  );
  if (!access.canContribute) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "You need contributor access to this project",
    );
  }
  const stored = await saveFile(`${organizationId}/${taskId}`, file);
  try {
    const attachment = await withTaskAccess(
      userId,
      organizationId,
      taskId,
      "contribute",
      async (tx) => {
        const created = await tx.attachment.create({
          data: {
            organizationId,
            taskId,
            uploadedById: userId,
            fileName: safeFileName(file.originalname),
            fileUrl: stored.fileUrl,
            mimeType: file.mimetype,
            fileSize: BigInt(file.size),
          },
          select: attachmentSelect,
        });
        await recordActivity(tx, {
          organizationId,
          actorId: userId,
          entityType: "TASK",
          entityId: taskId,
          action: "attachment.uploaded",
          metadata: {
            projectId: task.projectId,
            attachmentId: created.id,
            fileName: created.fileName,
          },
        });
        return present(created);
      },
    );
    emitToProject(task.projectId, "attachment:created", attachment);
    return attachment;
  } catch (error) {
    await removeFile(stored.fileUrl);
    throw error;
  }
};

const listAttachments = async (
  userId: string,
  organizationId: string,
  taskId: string,
  query: IPagination,
) => {
  await getTaskAccess(prisma, userId, organizationId, taskId);
  const where = { organizationId, taskId };
  const [rows, total] = await prisma.$transaction([
    prisma.attachment.findMany({
      where,
      select: attachmentSelect,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      ...toSkipTake(query),
    }),
    prisma.attachment.count({ where }),
  ]);
  return { data: rows.map(present), pagination: buildPagination(query, total) };
};

const findAttachment = async (
  organizationId: string,
  taskId: string,
  attachmentId: string,
) => {
  const attachment = await prisma.attachment.findFirst({
    where: { id: attachmentId, taskId, organizationId },
    select: attachmentSelect,
  });
  if (!attachment) throw attachmentNotFound();
  return attachment;
};

const getAttachment = async (
  userId: string,
  organizationId: string,
  taskId: string,
  attachmentId: string,
) => {
  await getTaskAccess(prisma, userId, organizationId, taskId);
  return present(await findAttachment(organizationId, taskId, attachmentId));
};

// Returns a stream for local files or the remote URL to redirect to.
const getDownload = async (
  userId: string,
  organizationId: string,
  taskId: string,
  attachmentId: string,
) => {
  await getTaskAccess(prisma, userId, organizationId, taskId);
  const attachment = await findAttachment(organizationId, taskId, attachmentId);
  if (!isLocalFile(attachment.fileUrl)) return { redirect: attachment.fileUrl };
  const stream = await openLocalFile(attachment.fileUrl).catch(() => {
    throw new ApiError(
      404,
      "FILE_MISSING",
      "The stored file is no longer available",
    );
  });
  return { stream, attachment };
};

// The uploader, project managers and org admins can delete.
const deleteAttachment = async (
  userId: string,
  organizationId: string,
  taskId: string,
  attachmentId: string,
) => {
  const { fileUrl, projectId } = await withTaskAccess(
    userId,
    organizationId,
    taskId,
    "view",
    async (tx, { task, access }) => {
      const attachment = await tx.attachment.findFirst({
        where: { id: attachmentId, taskId, organizationId },
        select: { id: true, uploadedById: true, fileUrl: true, fileName: true },
      });
      if (!attachment) throw attachmentNotFound();
      if (attachment.uploadedById !== userId && !access.canManage) {
        throw new ApiError(
          403,
          "FORBIDDEN",
          "Only the uploader or a project manager can delete this file",
        );
      }
      await tx.attachment.delete({ where: { id: attachment.id } });
      await recordActivity(tx, {
        organizationId,
        actorId: userId,
        entityType: "TASK",
        entityId: taskId,
        action: "attachment.deleted",
        metadata: {
          projectId: task.projectId,
          attachmentId,
          fileName: attachment.fileName,
        },
      });
      return { fileUrl: attachment.fileUrl, projectId: task.projectId };
    },
  );
  await removeFile(fileUrl);
  emitToProject(projectId, "attachment:deleted", { taskId, attachmentId });
  return { id: attachmentId };
};

export const attachmentService = {
  uploadAttachment,
  listAttachments,
  getAttachment,
  getDownload,
  deleteAttachment,
};
