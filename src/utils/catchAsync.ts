import { NextFunction, RequestHandler, Request, Response } from "express";
import httpStatus from "http-status";
import { ZodError } from "zod";
import { ApiError } from "./apiError";

export const catchAsync = (fn: RequestHandler) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      await fn(req, res, next);
    } catch (error) {
      // Typed errors go to the central handler so they keep their status code.
      if (error instanceof ApiError || error instanceof ZodError) {
        return next(error);
      }
      res.status(httpStatus.INTERNAL_SERVER_ERROR).json({
        success: false,
        statusCode: httpStatus.INTERNAL_SERVER_ERROR,
        message: "",
        error: (error as Error).message,
      });
    }
  };
};
