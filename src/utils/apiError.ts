import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import { Prisma } from "../generated/prisma/client";

export class ApiError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

// Map database errors that a client can cause to safe 4xx responses.
const fromPrismaError = (
  error: Prisma.PrismaClientKnownRequestError,
): ApiError | null => {
  switch (error.code) {
    case "P2002":
      return new ApiError(
        409,
        "CONFLICT",
        "A record with the same unique value already exists",
      );
    case "P2003":
      return new ApiError(
        400,
        "INVALID_REFERENCE",
        "A referenced record does not exist in this organization",
      );
    case "P2025":
      return new ApiError(404, "NOT_FOUND", "Record not found");
    case "P2034":
      return new ApiError(409, "CONFLICT", "The record changed, please retry");
    default:
      return null;
  }
};

export const notFoundHandler: RequestHandler = (req, _res, next) => {
  next(
    new ApiError(404, "ROUTE_NOT_FOUND", `Cannot ${req.method} ${req.path}`),
  );
};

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

  if (error?.type === "entity.parse.failed") {
    error = new ApiError(400, "VALIDATION_ERROR", "Invalid JSON body");
  } else if (error?.type === "entity.too.large") {
    error = new ApiError(413, "PAYLOAD_TOO_LARGE", "Request body is too large");
  } else if (error instanceof Prisma.PrismaClientKnownRequestError) {
    error = fromPrismaError(error) ?? error;
  }

  const failure =
    error instanceof ApiError
      ? error
      : new ApiError(500, "INTERNAL_SERVER_ERROR", "Internal server error");

  if (failure.statusCode >= 500) console.error(error);

  res.status(failure.statusCode).json({
    success: false,
    message: failure.message,
    code: failure.code,
    errors: null,
  });
};
