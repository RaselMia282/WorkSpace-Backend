import type { RequestHandler } from "express";
import httpStatus from "http-status";
import { sendResponse } from "../../utils/sendResponse";
import { projectParamsSchema } from "../project/project.validation";
import { milestoneService as service } from "./milestone.service";
import {
  createMilestoneSchema,
  milestoneListSchema,
  milestoneParamsSchema,
  updateMilestoneSchema,
} from "./milestone.validation";

const listMilestones: RequestHandler = async (req, res) => {
  const { organizationId, projectId } = projectParamsSchema.parse(req.params);
  const query = milestoneListSchema.parse(req.query);
  const result = await service.listMilestones(
    req.user.id,
    organizationId,
    projectId,
    query,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Milestones retrieved successfully",
    ...result,
  });
};

const getMilestone: RequestHandler = async (req, res) => {
  const { organizationId, projectId, milestoneId } =
    milestoneParamsSchema.parse(req.params);
  const data = await service.getMilestone(
    req.user.id,
    organizationId,
    projectId,
    milestoneId,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Milestone retrieved successfully",
    data,
  });
};

const createMilestone: RequestHandler = async (req, res) => {
  const { organizationId, projectId } = projectParamsSchema.parse(req.params);
  const payload = createMilestoneSchema.parse(req.body);
  const data = await service.createMilestone(
    req.user.id,
    organizationId,
    projectId,
    payload,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.CREATED,
    message: "Milestone created successfully",
    data,
  });
};

const updateMilestone: RequestHandler = async (req, res) => {
  const { organizationId, projectId, milestoneId } =
    milestoneParamsSchema.parse(req.params);
  const payload = updateMilestoneSchema.parse(req.body);
  const data = await service.updateMilestone(
    req.user.id,
    organizationId,
    projectId,
    milestoneId,
    payload,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Milestone updated successfully",
    data,
  });
};

const deleteMilestone: RequestHandler = async (req, res) => {
  const { organizationId, projectId, milestoneId } =
    milestoneParamsSchema.parse(req.params);
  const data = await service.deleteMilestone(
    req.user.id,
    organizationId,
    projectId,
    milestoneId,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Milestone deleted successfully",
    data,
  });
};

export const milestoneController = {
  listMilestones,
  getMilestone,
  createMilestone,
  updateMilestone,
  deleteMilestone,
};
