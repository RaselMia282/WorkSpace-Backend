import type { RequestHandler } from "express";
import httpStatus from "http-status";
import { sendResponse } from "../../utils/sendResponse";
import { organizationParamsSchema } from "../organization/organization.validation";
import { projectParamsSchema } from "../project/project.validation";
import { taskService as service } from "./task.service";
import {
  boardQuerySchema,
  createTaskSchema,
  moveTaskSchema,
  myTasksQuerySchema,
  subtaskListSchema,
  taskListSchema,
  taskParamsSchema,
  updateTaskSchema,
} from "./task.validation";

const createTask: RequestHandler = async (req, res) => {
  const { organizationId, projectId } = projectParamsSchema.parse(req.params);
  const payload = createTaskSchema.parse(req.body);
  const data = await service.createTask(
    req.user.id,
    organizationId,
    projectId,
    payload,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.CREATED,
    message: "Task created successfully",
    data,
  });
};

const listTasks: RequestHandler = async (req, res) => {
  const { organizationId, projectId } = projectParamsSchema.parse(req.params);
  const query = taskListSchema.parse(req.query);
  const result = await service.listTasks(
    req.user.id,
    organizationId,
    projectId,
    query,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Tasks retrieved successfully",
    ...result,
  });
};

const getBoard: RequestHandler = async (req, res) => {
  const { organizationId, projectId } = projectParamsSchema.parse(req.params);
  const query = boardQuerySchema.parse(req.query);
  const data = await service.getBoard(
    req.user.id,
    organizationId,
    projectId,
    query,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Board retrieved successfully",
    data,
  });
};

const getMyTasks: RequestHandler = async (req, res) => {
  const { organizationId } = organizationParamsSchema.parse(req.params);
  const query = myTasksQuerySchema.parse(req.query);
  const result = await service.getMyTasks(req.user.id, organizationId, query);
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "My tasks retrieved successfully",
    ...result,
  });
};

const getTask: RequestHandler = async (req, res) => {
  const { organizationId, taskId } = taskParamsSchema.parse(req.params);
  const data = await service.getTask(req.user.id, organizationId, taskId);
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Task retrieved successfully",
    data,
  });
};

const updateTask: RequestHandler = async (req, res) => {
  const { organizationId, taskId } = taskParamsSchema.parse(req.params);
  const payload = updateTaskSchema.parse(req.body);
  const data = await service.updateTask(
    req.user.id,
    organizationId,
    taskId,
    payload,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Task updated successfully",
    data,
  });
};

const moveTask: RequestHandler = async (req, res) => {
  const { organizationId, taskId } = taskParamsSchema.parse(req.params);
  const payload = moveTaskSchema.parse(req.body);
  const data = await service.moveTask(
    req.user.id,
    organizationId,
    taskId,
    payload,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Task moved successfully",
    data,
  });
};

const archiveTask: RequestHandler = async (req, res) => {
  const { organizationId, taskId } = taskParamsSchema.parse(req.params);
  const data = await service.archiveTask(req.user.id, organizationId, taskId);
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Task archived successfully",
    data,
  });
};

const restoreTask: RequestHandler = async (req, res) => {
  const { organizationId, taskId } = taskParamsSchema.parse(req.params);
  const data = await service.restoreTask(req.user.id, organizationId, taskId);
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Task restored successfully",
    data,
  });
};

const listSubtasks: RequestHandler = async (req, res) => {
  const { organizationId, taskId } = taskParamsSchema.parse(req.params);
  const query = subtaskListSchema.parse(req.query);
  const result = await service.listSubtasks(
    req.user.id,
    organizationId,
    taskId,
    query,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Subtasks retrieved successfully",
    ...result,
  });
};

export const taskController = {
  createTask,
  listTasks,
  getBoard,
  getMyTasks,
  getTask,
  updateTask,
  moveTask,
  archiveTask,
  restoreTask,
  listSubtasks,
};
