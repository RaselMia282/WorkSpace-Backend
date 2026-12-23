import type { RequestHandler } from "express";
import httpStatus from "http-status";
import { sendResponse } from "../../utils/sendResponse";
import { userService } from "./user.service";
import {
  changePasswordSchema,
  updateProfileSchema,
} from "./user.validation";

const getMe: RequestHandler = async (req, res) => {
  const data = await userService.getMe(req.user.id);
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Profile retrieved successfully",
    data,
  });
};

const updateMe: RequestHandler = async (req, res) => {
  const payload = updateProfileSchema.parse(req.body);
  const data = await userService.updateMe(req.user.id, payload);
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Profile updated successfully",
    data,
  });
};

const changePassword: RequestHandler = async (req, res) => {
  const payload = changePasswordSchema.parse(req.body);
  const data = await userService.changePassword(req.user.id, payload);
  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Password changed successfully",
    data,
  });
};

export const userController = { getMe, updateMe, changePassword };
