import type { RequestHandler } from "express";
import httpStatus from "http-status";
import { sendResponse } from "../../utils/sendResponse";
import { organizationParamsSchema } from "../organization/organization.validation";
import { projectParamsSchema } from "../project/project.validation";
import { dashboardService as service } from "./dashboard.service";
import {
  dashboardQuerySchema,
  projectAnalyticsQuerySchema,
  projectReportQuerySchema,
} from "./dashboard.validation";

const getDashboard: RequestHandler = async (req, res) => {
  const { organizationId } = organizationParamsSchema.parse(req.params);
  const query = dashboardQuerySchema.parse(req.query);
  const data = await service.getDashboard(req.user.id, organizationId, query);
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Dashboard retrieved successfully",
    data,
  });
};

const getProjectAnalytics: RequestHandler = async (req, res) => {
  const { organizationId, projectId } = projectParamsSchema.parse(req.params);
  const query = projectAnalyticsQuerySchema.parse(req.query);
  const data = await service.getProjectAnalytics(
    req.user.id,
    organizationId,
    projectId,
    query,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Project analytics retrieved successfully",
    data,
  });
};

const getProjectReport: RequestHandler = async (req, res) => {
  const { organizationId } = organizationParamsSchema.parse(req.params);
  const query = projectReportQuerySchema.parse(req.query);
  const result = await service.getProjectReport(
    req.user.id,
    organizationId,
    query,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Project report retrieved successfully",
    ...result,
  });
};

export const dashboardController = {
  getDashboard,
  getProjectAnalytics,
  getProjectReport,
};
