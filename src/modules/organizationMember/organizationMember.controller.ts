import type { RequestHandler } from "express";
import httpStatus from "http-status";
import { sendResponse } from "../../utils/sendResponse";
import {
  organizationListSchema,
  organizationParamsSchema,
} from "../organization/organization.validation";
import { organizationMemberService } from "./organizationMember.service";
import {
  changeRoleSchema,
  changeStatusSchema,
  memberParamsSchema,
} from "./organizationMember.validation";

const listMembers: RequestHandler = async (req, res) => {
  const { organizationId } = organizationParamsSchema.parse(req.params);
  const query = organizationListSchema.parse(req.query);
  const result = await organizationMemberService.listMembers(
    req.user.id,
    organizationId,
    query,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Members retrieved successfully",
    ...result,
  });
};

const getMember: RequestHandler = async (req, res) => {
  const { organizationId, memberId } = memberParamsSchema.parse(req.params);
  const data = await organizationMemberService.getMember(
    req.user.id,
    organizationId,
    memberId,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Member retrieved successfully",
    data,
  });
};

const changeRole: RequestHandler = async (req, res) => {
  const { organizationId, memberId } = memberParamsSchema.parse(req.params);
  const payload = changeRoleSchema.parse(req.body);
  const data = await organizationMemberService.updateMember(
    req.user.id,
    organizationId,
    memberId,
    payload,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Member role updated",
    data,
  });
};

const changeStatus: RequestHandler = async (req, res) => {
  const { organizationId, memberId } = memberParamsSchema.parse(req.params);
  const payload = changeStatusSchema.parse(req.body);
  const data = await organizationMemberService.updateMember(
    req.user.id,
    organizationId,
    memberId,
    payload,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Member status updated",
    data,
  });
};

const removeMember: RequestHandler = async (req, res) => {
  const { organizationId, memberId } = memberParamsSchema.parse(req.params);
  const data = await organizationMemberService.updateMember(
    req.user.id,
    organizationId,
    memberId,
    { status: "REMOVED" },
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Member removed",
    data,
  });
};

const leaveOrganization: RequestHandler = async (req, res) => {
  const { organizationId } = organizationParamsSchema.parse(req.params);
  const data = await organizationMemberService.leaveOrganization(
    req.user.id,
    organizationId,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "You left the organization",
    data,
  });
};

export const organizationMemberController = {
  listMembers,
  getMember,
  changeRole,
  changeStatus,
  removeMember,
  leaveOrganization,
};
