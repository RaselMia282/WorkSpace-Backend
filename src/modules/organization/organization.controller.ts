import httpStatus from "http-status";
import type { RequestHandler } from "express";
import { sendResponse } from "../../utils/sendResponse";
import { organizationService } from "./organization.service";
import {
  createOrganizationSchema,
} from "./organization.validation";

const createOrganization: RequestHandler = async (req, res) => {
  const payload = createOrganizationSchema.parse(req.body);
  const result = await organizationService.createOrganizationIntoDB(
    req.user.id,
    payload,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.CREATED,
    message: "Organization created successfully",
    data: result,
  });
};

export const organizationController = {
  createOrganization,
};
