import type { RequestHandler } from "express";
import httpStatus from "http-status";
import { sendResponse } from "../../utils/sendResponse";
import { organizationParamsSchema } from "../organization/organization.validation";
import { aiService as service } from "./ai.service";
import {
  applyBreakdownSchema,
  generationListSchema,
  generationParamsSchema,
  projectBreakdownSchema,
  taskDescriptionSchema,
} from "./ai.validation";

const generateTaskDescription: RequestHandler = async (req, res) => {
  const { organizationId } = organizationParamsSchema.parse(req.params);
  const payload = taskDescriptionSchema.parse(req.body);
  const data = await service.generateTaskDescription(
    req.user.id,
    organizationId,
    payload,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Task description generated",
    data,
  });
};

const generateProjectBreakdown: RequestHandler = async (req, res) => {
  const { organizationId } = organizationParamsSchema.parse(req.params);
  const payload = projectBreakdownSchema.parse(req.body);
  const data = await service.generateProjectBreakdown(
    req.user.id,
    organizationId,
    payload,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Project breakdown generated",
    data,
  });
};

const applyProjectBreakdown: RequestHandler = async (req, res) => {
  const { organizationId } = organizationParamsSchema.parse(req.params);
  const payload = applyBreakdownSchema.parse(req.body);
  const data = await service.applyProjectBreakdown(
    req.user.id,
    organizationId,
    payload,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.CREATED,
    message: "Approved plan applied to the project",
    data,
  });
};

const listMyGenerations: RequestHandler = async (req, res) => {
  const { organizationId } = organizationParamsSchema.parse(req.params);
  const query = generationListSchema.parse(req.query);
  const result = await service.listMyGenerations(
    req.user.id,
    organizationId,
    query,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "AI generations retrieved successfully",
    ...result,
  });
};

const getGeneration: RequestHandler = async (req, res) => {
  const { organizationId, generationId } = generationParamsSchema.parse(
    req.params,
  );
  const data = await service.getGeneration(
    req.user.id,
    organizationId,
    generationId,
  );
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "AI generation retrieved successfully",
    data,
  });
};

export const aiController = {
  generateTaskDescription,
  generateProjectBreakdown,
  applyProjectBreakdown,
  listMyGenerations,
  getGeneration,
};
