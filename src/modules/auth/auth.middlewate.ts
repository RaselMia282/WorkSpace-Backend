import { JsonWebTokenError } from "jsonwebtoken";
import { z } from "zod";
import config from "../../config";
import { prisma } from "../../lib/prisma";
import { ApiError } from "../../utils/apiError";
import type { RequestHandler } from "express";
import { jwtUtilis } from "../../utils/jwt";

declare global {
  namespace Express {
    interface Request {
      user?: { id: string; email: string };
    }
  }
}

// The login token identifies the user. Roles belong to organization memberships.
export const auth = (): RequestHandler => async (req, res, next) => {
  const headerToken = req.headers.authorization?.replace(/^Bearer\s+/i, "");
  // An explicit Authorization header wins over the cookie (API clients, Postman).
  const token = headerToken || req.cookies?.accessToken;
  const unauthorized = new ApiError(
    401,
    "UNAUTHORIZED",
    "A valid access token is required",
  );
  if (!token || typeof token !== "string") throw unauthorized;
  if (!config.jwt_access_secret)
    throw new Error("JWT access secret is not configured");

  if (
    !headerToken &&
    req.cookies?.accessToken &&
    req.method !== "GET" &&
    req.headers["sec-fetch-site"] === "cross-site"
  ) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "Cross-site cookie requests are not allowed",
    );
  }

  let payload;
  try {
    payload = jwtUtilis.verifyToken(token, config.jwt_access_secret);
  } catch (error) {
    if (error instanceof JsonWebTokenError) throw unauthorized;
    throw error;
  }
  if (
    !z.uuid().safeParse(payload.id).success ||
    typeof payload.email !== "string"
  ) {
    throw unauthorized;
  }

  const user = await prisma.user.findUnique({
    where: { id: payload.id, email: payload.email, deletedAt: null },
    select: { id: true, email: true, status: true },
  });
  if (!user) throw unauthorized;
  if (user.status !== "ACTIVE") {
    throw new ApiError(403, "FORBIDDEN", "Your account is suspended");
  }

  req.user = { id: user.id, email: user.email };
  next();
};
