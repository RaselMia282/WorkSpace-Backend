import type { RequestHandler } from "express";
import httpStatus from "http-status";
import { sendResponse } from "../../utils/sendResponse";
import { projectParamsSchema } from "../project/project.validation";
import { projectMemberService as service } from "./projectMember.service";
import {
  addProjectMemberSchema,
  projectMemberListSchema,
  projectMemberParamsSchema,
  updateProjectMemberSchema,
} from "./projectMember.validation";

const listMembers: RequestHandler = async (req, res) => {
  const { organizationId, projectId } = projectParamsSchema.parse(req.params);
  const query = projectMemberListSchema.parse(req.query);
  const result = await service.listMembers(
    req.user.id,
    organizationId,
    projectId,
    query,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Project members retrieved successfully",
    ...result,
  });
};

const addMember: RequestHandler = async (req, res) => {
  const { organizationId, projectId } = projectParamsSchema.parse(req.params);
  const payload = addProjectMemberSchema.parse(req.body);
  const data = await service.addMember(
    req.user.id,
    organizationId,
    projectId,
    payload,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.CREATED,
    message: "Project member added",
    data,
  });
};

const updateMember: RequestHandler = async (req, res) => {
  const { organizationId, projectId, memberId } =
    projectMemberParamsSchema.parse(req.params);
  const payload = updateProjectMemberSchema.parse(req.body);
  const data = await service.updateMember(
    req.user.id,
    organizationId,
    projectId,
    memberId,
    payload,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Project member role updated",
    data,
  });
};

const removeMember: RequestHandler = async (req, res) => {
  const { organizationId, projectId, memberId } =
    projectMemberParamsSchema.parse(req.params);
  const data = await service.removeMember(
    req.user.id,
    organizationId,
    projectId,
    memberId,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Project member removed",
    data,
  });
};

export const projectMemberController = {
  listMembers,
  addMember,
  updateMember,
  removeMember,
};
