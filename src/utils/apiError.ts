import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";

export class ApiError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export const apiErrorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);

  if (error instanceof ZodError) {
    res.status(400).json({
      success: false,
      code: "VALIDATION_ERROR",
      message: "Validation failed",
      errors: error.issues.map(({ path, message }) => ({
        field: path.join(".") || "body",
        message,
      })),
    });
    return;
  }

  if (error.type === "entity.parse.failed") {
    error = new ApiError(400, "VALIDATION_ERROR", "Invalid JSON body");
  } else if (error.type === "entity.too.large") {
    error = new ApiError(413, "PAYLOAD_TOO_LARGE", "Request body is too large");
  }
  const failure =
    error instanceof ApiError
      ? error
      : new ApiError(500, "INTERNAL_SERVER_ERROR", "Internal server error");

  res.status(failure.statusCode).json({
    success: false,
    message: failure.message,
    code: failure.code,
    errors: null,
  });
};
