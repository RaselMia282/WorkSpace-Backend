import type { RequestHandler } from "express";
import httpStatus from "http-status";
import { sendResponse } from "../../utils/sendResponse";
import { organizationParamsSchema } from "../organization/organization.validation";
import { projectService as service } from "./project.service";
import {
  createProjectSchema,
  projectActivityQuerySchema,
  projectListSchema,
  projectParamsSchema,
  updateProjectSchema,
  workspaceProjectParamsSchema,
} from "./project.validation";

const createProject: RequestHandler = async (req, res) => {
  const { organizationId, workspaceId } = workspaceProjectParamsSchema.parse(
    req.params,
  );
  const payload = createProjectSchema.parse(req.body);
  const data = await service.createProject(
    req.user.id,
    organizationId,
    workspaceId,
    payload,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.CREATED,
    message: "Project created successfully",
    data,
  });
};

const listProjects: RequestHandler = async (req, res) => {
  const { organizationId } = organizationParamsSchema.parse(req.params);
  const query = projectListSchema.parse(req.query);
  const result = await service.listProjects(req.user.id, organizationId, query);
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Projects retrieved successfully",
    ...result,
  });
};

const listWorkspaceProjects: RequestHandler = async (req, res) => {
  const { organizationId, workspaceId } = workspaceProjectParamsSchema.parse(
    req.params,
  );
  const query = projectListSchema.parse({ ...req.query, workspaceId });
  const result = await service.listProjects(req.user.id, organizationId, query);
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Projects retrieved successfully",
    ...result,
  });
};

const getProject: RequestHandler = async (req, res) => {
  const { organizationId, projectId } = projectParamsSchema.parse(req.params);
  const data = await service.getProject(req.user.id, organizationId, projectId);
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Project retrieved successfully",
    data,
  });
};

const updateProject: RequestHandler = async (req, res) => {
  const { organizationId, projectId } = projectParamsSchema.parse(req.params);
  const payload = updateProjectSchema.parse(req.body);
  const data = await service.updateProject(
    req.user.id,
    organizationId,
    projectId,
    payload,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Project updated successfully",
    data,
  });
};

const archiveProject: RequestHandler = async (req, res) => {
  const { organizationId, projectId } = projectParamsSchema.parse(req.params);
  const data = await service.archiveProject(
    req.user.id,
    organizationId,
    projectId,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Project archived successfully",
    data,
  });
};

const restoreProject: RequestHandler = async (req, res) => {
  const { organizationId, projectId } = projectParamsSchema.parse(req.params);
  const data = await service.restoreProject(
    req.user.id,
    organizationId,
    projectId,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Project restored successfully",
    data,
  });
};

const getProjectActivity: RequestHandler = async (req, res) => {
  const { organizationId, projectId } = projectParamsSchema.parse(req.params);
  const query = projectActivityQuerySchema.parse(req.query);
  const result = await service.getProjectActivity(
    req.user.id,
    organizationId,
    projectId,
    query,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Project activity retrieved successfully",
    ...result,
  });
};

export const projectController = {
  createProject,
  listProjects,
  listWorkspaceProjects,
  getProject,
  updateProject,
  archiveProject,
  restoreProject,
  getProjectActivity,
};
