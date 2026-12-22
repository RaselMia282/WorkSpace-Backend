import { NextFunction, Request, Response } from "express";
import { catchAsync } from "../../utils/catchAsync";
import {
  forgotPasswordSchema,
  googleLoginSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from "./auth.validation";
import { authService } from "./auth.service";
import { sendResponse } from "../../utils/sendResponse";
import httpStatus from "http-status";
import {
  ACCESS_COOKIE_MAX_AGE,
  cookieOptions,
  REFRESH_COOKIE_MAX_AGE,
} from "../../utils/cookie";

const pendingRegisterUser = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const payload = registerSchema.safeParse(req.body);
    if (!payload.success) {
      throw new Error(payload.error.message);
    }

    const result = await authService.pendingRegisterUserIntoDB(payload.data);

    sendResponse(res, {
      success: true,
      statusCode: httpStatus.CREATED,
      message: "User registered successful",
      data: result,
    });
  },
);

const verifyEmailAndCreateUser = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const payload = verifyEmailSchema.safeParse(req.body);

    if (!payload.success) {
      throw new Error(payload.error.message);
    }

    const result = await authService.verifyEmailAndCreateUserIntoDB(
      payload.data,
    );

    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Email verified successfully",
      data: result,
    });
  },
);

const loginUser = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const payload = loginSchema.safeParse(req.body);
    if (!payload.success) {
      throw new Error(payload.error.message);
    }
    const { accessToken, refreshToken, result } =
      await authService.loginUserIntoDB(payload.data);
    res.cookie("accessToken", accessToken, {
      ...cookieOptions,
      maxAge: ACCESS_COOKIE_MAX_AGE,
    });
    res.cookie("refreshToken", refreshToken, {
      ...cookieOptions,
      maxAge: REFRESH_COOKIE_MAX_AGE,
    });
    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Login successfull.Thank You",
      data: result,
    });
  },
);

const forgotPassword = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const payload = forgotPasswordSchema.safeParse(req.body);
    if (!payload.success) {
      throw new Error(payload.error.message);
    }

    const result = await authService.forgotPasswordIntoDB(payload.data);

    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message:
        "If an account with that email exists, a password reset OTP has been sent",
      data: result,
    });
  },
);

const resetPassword = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const payload = resetPasswordSchema.safeParse(req.body);
    if (!payload.success) {
      throw new Error(payload.error.message);
    }
    const result = await authService.resetPasswordIntoDB(payload.data);

    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Password reset successful",
      data: result,
    });
  },
);

const logout = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    res.clearCookie("accessToken", cookieOptions);
    res.clearCookie("refreshToken", cookieOptions);

    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Logout successful",
      data: null,
    });
  },
);

const getMyProfile = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const userId = req.user?.id;
    const result = await authService.getMyProfileIntoDB(userId as string);

    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Profile retrieved successfully",
      data: null,
    });
  },
);

const googleLogin = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const payload = googleLoginSchema.safeParse(req.body);
    if (!payload.success) {
      throw new Error(payload.error.message);
    }
    const result = await authService.googleLoginIntoDB(payload.data);
    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Google login successfull",
      data: result,
    });
  },
);

export const authController = {
  pendingRegisterUser,
  verifyEmailAndCreateUser,
  loginUser,
  forgotPassword,
  resetPassword,
  logout,
  getMyProfile,
  googleLogin,
};
