import type { RequestHandler } from "express";
import httpStatus from "http-status";
import { sendResponse } from "../../utils/sendResponse";
import { taskParamsSchema } from "../task/task.validation";
import { taskAssigneeService as service } from "./taskAssignee.service";
import {
  assigneeParamsSchema,
  assignUsersSchema,
} from "./taskAssignee.validation";

const listAssignees: RequestHandler = async (req, res) => {
  const { organizationId, taskId } = taskParamsSchema.parse(req.params);
  const data = await service.listAssignees(req.user.id, organizationId, taskId);
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Assignees retrieved successfully",
    data,
  });
};

const assignUsers: RequestHandler = async (req, res) => {
  const { organizationId, taskId } = taskParamsSchema.parse(req.params);
  const { userIds } = assignUsersSchema.parse(req.body);
  const data = await service.assignUsers(
    req.user.id,
    organizationId,
    taskId,
    userIds,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Task assigned successfully",
    data,
  });
};

const unassignUser: RequestHandler = async (req, res) => {
  const { organizationId, taskId, userId } = assigneeParamsSchema.parse(
    req.params,
  );
  const data = await service.unassignUser(
    req.user.id,
    organizationId,
    taskId,
    userId,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Assignee removed",
    data,
  });
};

export const taskAssigneeController = {
  listAssignees,
  assignUsers,
  unassignUser,
};
