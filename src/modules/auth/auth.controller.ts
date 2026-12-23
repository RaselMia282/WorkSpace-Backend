import { NextFunction, Request, Response } from "express";
import { catchAsync } from "../../utils/catchAsync";
import {
  forgotPasswordSchema,
  googleLoginSchema,
  loginSchema,
  refreshTokenSchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from "./auth.validation";
import { authService } from "./auth.service";
import { sendResponse } from "../../utils/sendResponse";
import httpStatus from "http-status";
import { ApiError } from "../../utils/apiError";
import {
  ACCESS_COOKIE_MAX_AGE,
  cookieOptions,
  REFRESH_COOKIE_MAX_AGE,
} from "../../utils/cookie";

const pendingRegisterUser = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const payload = registerSchema.safeParse(req.body);
    if (!payload.success) {
      throw payload.error;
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
      throw payload.error;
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
      throw payload.error;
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
      throw payload.error;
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
      throw payload.error;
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
      data: result,
    });
  },
);

const refreshToken = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const payload = refreshTokenSchema.safeParse({
      refreshToken: req.cookies?.refreshToken ?? req.body?.refreshToken,
    });
    if (!payload.success) {
      throw new ApiError(
        401,
        "INVALID_REFRESH_TOKEN",
        "A refresh token is required",
      );
    }
    const tokens = await authService.refreshTokenIntoDB(
      payload.data.refreshToken,
    );
    res.cookie("accessToken", tokens.accessToken, {
      ...cookieOptions,
      maxAge: ACCESS_COOKIE_MAX_AGE,
    });
    res.cookie("refreshToken", tokens.refreshToken, {
      ...cookieOptions,
      maxAge: REFRESH_COOKIE_MAX_AGE,
    });
    sendResponse(res, {
      success: true,
      statusCode: httpStatus.OK,
      message: "Access token refreshed",
      data: null,
    });
  },
);

const googleLogin = catchAsync(
  async (req: Request, res: Response, next: NextFunction) => {
    const payload = googleLoginSchema.safeParse(req.body);
    if (!payload.success) {
      throw payload.error;
    }
    const result = await authService.googleLoginIntoDB(payload.data);
    res.cookie("accessToken", result.accessToken, {
      ...cookieOptions,
      maxAge: ACCESS_COOKIE_MAX_AGE,
    });
    res.cookie("refreshToken", result.refreshToken, {
      ...cookieOptions,
      maxAge: REFRESH_COOKIE_MAX_AGE,
    });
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
  refreshToken,
};
