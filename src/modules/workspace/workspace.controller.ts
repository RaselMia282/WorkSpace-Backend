import { NextFunction, Request, Response } from "express";
import { catchAsync } from "../../utils/catchAsync";
import {
  createWorkspaceSchema,
  updateWorkspaceSchema,
} from "./workspace.validation";
import { workspaceService } from "./workspace.service";
import { sendResponse } from "../../utils/sendResponse";
import httpStatus from "http-status";

const createWorkspace = catchAsync(async (req: Request, res: Response) => {
  const { params, body } = createWorkspaceSchema.parse({
    params: req.params,
    body: req.body ?? {},
  });
  const result = await workspaceService.createWorkspaceIntoDB({
    organizationId: params.organizationId,
    createdById: req.user.id,
    name: body.name,
    slug: body.slug,
    description: body.description,
  });
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.CREATED,
    message: "Workspace created successfully",
    data: result,
  });
});

const getSingleWorkspaceById = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const { organizationId, workspaceId } = req.params;

    const result = await workspaceService.getSingleWorkspaceByIdIntoDB(
      organizationId as string,
      workspaceId as string,
    );

    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Workspace retrieved successfully",
      data: result,
    });
  },
);

const getAllWorkspace = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const { organizationId } = req.params;

    const result = await workspaceService.getAllWorkspaceIntoDB(
      organizationId as string,
    );

    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Workspaces retrieved successfully",
      data: result,
    });
  },
);

const updateWorkspace = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const { organizationId, workspaceId } = req.params;

    const payload = updateWorkspaceSchema.safeParse({
      params: req.params,
      body: req.body ?? {},
    });

    if (!payload.success) {
      throw payload.error;
    }

    const result = await workspaceService.updateWorkspaceIntoDB(
      organizationId as string,
      workspaceId as string,
      payload.data.body,
      req.user.id,
    );

    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Workspace updated successfully",
      data: result,
    });
  },
);


const deleteWorkspace = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const { organizationId, workspaceId } = req.params;

    const result = await workspaceService.deleteWorkspaceIntoDB(
      organizationId as string,
      workspaceId as string,
      req.user.id,
    );

    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Workspace archived successfully",
      data: result,
    });
  },
);


export const workspaceController = {
  createWorkspace,
  getSingleWorkspaceById,
  getAllWorkspace,
  updateWorkspace,
  deleteWorkspace,
};
