import type { RequestHandler } from "express";
import httpStatus from "http-status";
import { sendResponse } from "../../utils/sendResponse";
import { taskParamsSchema } from "../task/task.validation";
import { commentService as service } from "./comment.service";
import {
  commentBodySchema,
  commentListSchema,
  commentParamsSchema,
} from "./comment.validation";

const listComments: RequestHandler = async (req, res) => {
  const { organizationId, taskId } = taskParamsSchema.parse(req.params);
  const query = commentListSchema.parse(req.query);
  const result = await service.listComments(
    req.user.id,
    organizationId,
    taskId,
    query,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Comments retrieved successfully",
    ...result,
  });
};

const addComment: RequestHandler = async (req, res) => {
  const { organizationId, taskId } = taskParamsSchema.parse(req.params);
  const { content } = commentBodySchema.parse(req.body);
  const data = await service.addComment(
    req.user.id,
    organizationId,
    taskId,
    content,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.CREATED,
    message: "Comment added",
    data,
  });
};

const updateComment: RequestHandler = async (req, res) => {
  const { organizationId, taskId, commentId } = commentParamsSchema.parse(
    req.params,
  );
  const { content } = commentBodySchema.parse(req.body);
  const data = await service.updateComment(
    req.user.id,
    organizationId,
    taskId,
    commentId,
    content,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Comment updated",
    data,
  });
};

const deleteComment: RequestHandler = async (req, res) => {
  const { organizationId, taskId, commentId } = commentParamsSchema.parse(
    req.params,
  );
  const data = await service.deleteComment(
    req.user.id,
    organizationId,
    taskId,
    commentId,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Comment deleted",
    data,
  });
};

export const commentController = {
  listComments,
  addComment,
  updateComment,
  deleteComment,
};
