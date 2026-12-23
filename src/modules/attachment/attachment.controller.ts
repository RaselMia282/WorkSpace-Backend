import type { RequestHandler } from "express";
import httpStatus from "http-status";
import { sendResponse } from "../../utils/sendResponse";
import { taskParamsSchema } from "../task/task.validation";
import { attachmentService as service } from "./attachment.service";
import {
  attachmentListSchema,
  attachmentParamsSchema,
} from "./attachment.validation";

const uploadAttachment: RequestHandler = async (req, res) => {
  const { organizationId, taskId } = taskParamsSchema.parse(req.params);
  const data = await service.uploadAttachment(
    req.user.id,
    organizationId,
    taskId,
    req.file!,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.CREATED,
    message: "File uploaded",
    data,
  });
};

const listAttachments: RequestHandler = async (req, res) => {
  const { organizationId, taskId } = taskParamsSchema.parse(req.params);
  const query = attachmentListSchema.parse(req.query);
  const result = await service.listAttachments(
    req.user.id,
    organizationId,
    taskId,
    query,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Attachments retrieved successfully",
    ...result,
  });
};

const getAttachment: RequestHandler = async (req, res) => {
  const { organizationId, taskId, attachmentId } = attachmentParamsSchema.parse(
    req.params,
  );
  const data = await service.getAttachment(
    req.user.id,
    organizationId,
    taskId,
    attachmentId,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Attachment retrieved successfully",
    data,
  });
};

const downloadAttachment: RequestHandler = async (req, res) => {
  const { organizationId, taskId, attachmentId } = attachmentParamsSchema.parse(
    req.params,
  );
  const result = await service.getDownload(
    req.user.id,
    organizationId,
    taskId,
    attachmentId,
  );
  if ("redirect" in result) return res.redirect(result.redirect);
  const { attachment, stream } = result;
  res.setHeader("Content-Type", attachment.mimeType);
  res.setHeader("Content-Length", String(attachment.fileSize));
  res.setHeader(
    "Content-Disposition",
    `attachment; filename*=UTF-8''${encodeURIComponent(attachment.fileName)}`,
  );
  stream.pipe(res);
};

const deleteAttachment: RequestHandler = async (req, res) => {
  const { organizationId, taskId, attachmentId } = attachmentParamsSchema.parse(
    req.params,
  );
  const data = await service.deleteAttachment(
    req.user.id,
    organizationId,
    taskId,
    attachmentId,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Attachment deleted",
    data,
  });
};

export const attachmentController = {
  uploadAttachment,
  listAttachments,
  getAttachment,
  downloadAttachment,
  deleteAttachment,
};
