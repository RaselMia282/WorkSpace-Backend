import type { RequestHandler } from "express";
import httpStatus from "http-status";
import { sendResponse } from "../../utils/sendResponse";
import { organizationParamsSchema } from "../organization/organization.validation";
import { taskParamsSchema } from "../task/task.validation";
import { labelService as service } from "./label.service";
import {
  attachLabelsSchema,
  createLabelSchema,
  labelListSchema,
  labelParamsSchema,
  taskLabelParamsSchema,
  updateLabelSchema,
} from "./label.validation";

const listLabels: RequestHandler = async (req, res) => {
  const { organizationId } = organizationParamsSchema.parse(req.params);
  const query = labelListSchema.parse(req.query);
  const result = await service.listLabels(req.user.id, organizationId, query);
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Labels retrieved successfully",
    ...result,
  });
};

const createLabel: RequestHandler = async (req, res) => {
  const { organizationId } = organizationParamsSchema.parse(req.params);
  const payload = createLabelSchema.parse(req.body);
  const data = await service.createLabel(req.user.id, organizationId, payload);
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.CREATED,
    message: "Label created successfully",
    data,
  });
};

const updateLabel: RequestHandler = async (req, res) => {
  const { organizationId, labelId } = labelParamsSchema.parse(req.params);
  const payload = updateLabelSchema.parse(req.body);
  const data = await service.updateLabel(
    req.user.id,
    organizationId,
    labelId,
    payload,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Label updated successfully",
    data,
  });
};

const deleteLabel: RequestHandler = async (req, res) => {
  const { organizationId, labelId } = labelParamsSchema.parse(req.params);
  const data = await service.deleteLabel(req.user.id, organizationId, labelId);
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Label deleted successfully",
    data,
  });
};

const listTaskLabels: RequestHandler = async (req, res) => {
  const { organizationId, taskId } = taskParamsSchema.parse(req.params);
  const data = await service.listTaskLabels(
    req.user.id,
    organizationId,
    taskId,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Task labels retrieved successfully",
    data,
  });
};

const attachLabels: RequestHandler = async (req, res) => {
  const { organizationId, taskId } = taskParamsSchema.parse(req.params);
  const { labelIds } = attachLabelsSchema.parse(req.body);
  const data = await service.attachLabels(
    req.user.id,
    organizationId,
    taskId,
    labelIds,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Labels added to task",
    data,
  });
};

const detachLabel: RequestHandler = async (req, res) => {
  const { organizationId, taskId, labelId } = taskLabelParamsSchema.parse(
    req.params,
  );
  const data = await service.detachLabel(
    req.user.id,
    organizationId,
    taskId,
    labelId,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Label removed from task",
    data,
  });
};

export const labelController = {
  listLabels,
  createLabel,
  updateLabel,
  deleteLabel,
  listTaskLabels,
  attachLabels,
  detachLabel,
};
