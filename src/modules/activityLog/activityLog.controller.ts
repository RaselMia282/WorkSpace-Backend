import type { RequestHandler } from "express";
import httpStatus from "http-status";
import { sendResponse } from "../../utils/sendResponse";
import { organizationParamsSchema } from "../organization/organization.validation";
import { activityLogService } from "./activityLog.service";
import { activityLogQuerySchema } from "./activityLog.validation";

const listOrganizationActivity: RequestHandler = async (req, res) => {
  const { organizationId } = organizationParamsSchema.parse(req.params);
  const query = activityLogQuerySchema.parse(req.query);
  const result = await activityLogService.listOrganizationActivity(
    organizationId,
    query,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Activity logs retrieved successfully",
    ...result,
  });
};

export const activityLogController = { listOrganizationActivity };
