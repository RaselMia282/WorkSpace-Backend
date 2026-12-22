import type { RequestHandler } from "express";
import httpStatus from "http-status";
import { sendResponse } from "../../utils/sendResponse";
import {
  organizationParamsSchema,
  organizationListSchema,
} from "../organization/organization.validation";
import { organizationInvitationService as service } from "./organizationInvitation.service";
import {
  acceptInvitationSchema,
  invitationParamsSchema,
  sendInvitationSchema,
} from "./organizationInvitation.validation";

const sendInvitation: RequestHandler = async (req, res) => {
  const { organizationId } = organizationParamsSchema.parse(req.params);
  const payload = sendInvitationSchema.parse(req.body);
  const data = await service.sendInvitation(
    req.user.id,
    organizationId,
    payload,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.CREATED,
    message: "Invitation sent",
    data,
  });
};

const listInvitations: RequestHandler = async (req, res) => {
  const { organizationId } = organizationParamsSchema.parse(req.params);
  const query = organizationListSchema.parse(req.query);
  const result = await service.listInvitations(
    req.user.id,
    organizationId,
    query,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Invitations retrieved successfully",
    ...result,
  });
};

const resendInvitation: RequestHandler = async (req, res) => {
  const { organizationId, invitationId } = invitationParamsSchema.parse(
    req.params,
  );
  const data = await service.resendInvitation(
    req.user.id,
    organizationId,
    invitationId,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Invitation resent",
    data,
  });
};

const revokeInvitation: RequestHandler = async (req, res) => {
  const { organizationId, invitationId } = invitationParamsSchema.parse(
    req.params,
  );
  const data = await service.revokeInvitation(
    req.user.id,
    organizationId,
    invitationId,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Invitation revoked",
    data,
  });
};

const acceptInvitation: RequestHandler = async (req, res) => {
  const payload = acceptInvitationSchema.parse(req.body);
  const data = await service.acceptInvitation(req.user.id, payload);
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Invitation accepted",
    data,
  });
};

export const organizationInvitationController = {
  sendInvitation,
  listInvitations,
  resendInvitation,
  revokeInvitation,
  acceptInvitation,
};
