
import { Request, Response, NextFunction } from "express";
import { JwtPayload } from "jsonwebtoken";

import config from "../../config";
import { prisma } from "../../lib/prisma";
import { ApiError } from "../../utils/apiError";
import type { RequestHandler } from "express";
import { jwtUtilis } from "../../utils/jwt";

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
      };
    }
  }
}

export const auth = () => {
  return catchAsync(
    async (req: Request, res: Response, next: NextFunction) => {
      const token = req.cookies?.accessToken
        ? req.cookies.accessToken
        : req.headers.authorization?.startsWith("Bearer ")
          ? req.headers.authorization.split(" ")[1]
          : req.headers.authorization;

      if (!token) {
        throw new Error(
          "You are not logged in. Please log in to access this resource.",
        );
      }

      const verifyToken = jwtUtilis.verifyToken(
        token,
        config.jwt_access_secret as string,
      ) as JwtPayload;

      if (!verifyToken?.id || !verifyToken?.email) {
        throw new Error("Invalid token");
      }

      const { id, email } = verifyToken;

      const user = await prisma.user.findFirst({
        where: {
          id,
          email,
          status: "ACTIVE",
          deletedAt: null,
        },
      });

      if (!user) {
        throw new Error("User not found or account is not active");
      }

      req.user = {
        id: user.id,
        email: user.email,
      };

      next();
    },
  );
};
