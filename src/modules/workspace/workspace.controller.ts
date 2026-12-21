import { NextFunction, Request, Response } from "express";
import { catchAsync } from "../../utils/catchAsync";
import { createWorkspaceSchema } from "./workspace.validation";
import { workspaceService } from "./workspace.service";
import { sendResponse } from "../../utils/sendResponse";
import httpStatus from "http-status";

const createWorkspace = catchAsync(async (req: Request, res: Response) => {
  const { organizationId } = req.params;
  const createdById = req.user?.id;
  const result = await workspaceService.createWorkspaceIntoDB({
    organizationId,
    createdById,
    ...req.body,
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

export const workspaceController = {
  createWorkspace,
  getSingleWorkspaceById,
  getAllWorkspace,
};
