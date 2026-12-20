import httpStatus from "http-status";
import type { RequestHandler } from "express";
import { sendResponse } from "../../utils/sendResponse";
import { organizationService } from "./organization.service";
import {
  createOrganizationSchema,
  organizationListSchema,
  organizationParamsSchema,
  transferOwnerSchema,
  updateOrganizationSchema,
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

const getMyOrganizations: RequestHandler = async (req, res) => {
  const query = organizationListSchema.parse(req.query);
  const { data, pagination } =
    await organizationService.getMyOrganizationsFromDB(req.user.id, query);
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Organizations retrieved successfully",
    data,
    pagination,
  });
};

const getOrganization: RequestHandler = async (req, res) => {
  const { organizationId } = organizationParamsSchema.parse(req.params);
  const result = await organizationService.getOrganizationFromDB(
    req.user.id,
    organizationId,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Organization retrieved successfully",
    data: result,
  });
};

const updateOrganization: RequestHandler = async (req, res) => {
  const { organizationId } = organizationParamsSchema.parse(req.params);
  const payload = updateOrganizationSchema.parse(req.body);
  const result = await organizationService.updateOrganizationIntoDB(
    req.user.id,
    organizationId,
    payload,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Organization updated successfully",
    data: result,
  });
};

const deleteOrganization: RequestHandler = async (req, res) => {
  const { organizationId } = organizationParamsSchema.parse(req.params);
  const result = await organizationService.deleteOrganizationFromDB(
    req.user.id,
    organizationId,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Organization deletion requested",
    data: result,
  });
};

const transferOwnership: RequestHandler = async (req, res) => {
  const { organizationId } = organizationParamsSchema.parse(req.params);
  const payload = transferOwnerSchema.parse(req.body);
  const result = await organizationService.transferOwnershipIntoDB(
    req.user.id,
    organizationId,
    payload,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Ownership transferred successfully",
    data: result,
  });
};

export const organizationController = {
  createOrganization,
  getMyOrganizations,
  getOrganization,
  updateOrganization,
  deleteOrganization,
  transferOwnership,
};
