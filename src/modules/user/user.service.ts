import bcrypt from "bcryptjs";
import config from "../../config";
import { Prisma } from "../../generated/prisma/client";
import { prisma } from "../../lib/prisma";
import { ApiError } from "../../utils/apiError";
import type { IChangePassword, IUpdateProfile } from "./user.interface";

// Never return passwordHash.
export const publicUserSelect = {
  id: true,
  name: true,
  email: true,
  avatarUrl: true,
  phone: true,
  status: true,
  emailVerifiedAt: true,
  lastLoginAt: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.UserSelect;

const userNotFound = () => new ApiError(404, "USER_NOT_FOUND", "User not found");

const getMe = async (userId: string) => {
  const user = await prisma.user.findUnique({
    where: { id: userId, deletedAt: null },
    select: {
      ...publicUserSelect,
      memberships: {
        where: { status: "ACTIVE", organization: { deletedAt: null } },
        select: {
          role: true,
          organization: { select: { id: true, name: true, slug: true } },
        },
      },
    },
  });
  if (!user) throw userNotFound();
  const { memberships, ...profile } = user;
  return {
    ...profile,
    organizations: memberships.map(({ role, organization }) => ({
      ...organization,
      role,
    })),
  };
};

const updateMe = (userId: string, payload: IUpdateProfile) =>
  prisma.user.update({
    where: { id: userId, deletedAt: null },
    data: payload,
    select: publicUserSelect,
  });

const changePassword = async (userId: string, payload: IChangePassword) => {
  const user = await prisma.user.findUnique({
    where: { id: userId, deletedAt: null },
    select: { passwordHash: true },
  });
  if (!user) throw userNotFound();

  // Google-only accounts may set a first password without a current one.
  if (user.passwordHash) {
    const matches =
      payload.currentPassword !== undefined &&
      (await bcrypt.compare(payload.currentPassword, user.passwordHash));
    if (!matches) {
      throw new ApiError(
        400,
        "INVALID_PASSWORD",
        "Current password is incorrect",
      );
    }
  }

  await prisma.user.update({
    where: { id: userId },
    data: {
      passwordHash: await bcrypt.hash(
        payload.newPassword,
        Number(config.bcrypt_salt_rounds) || 12,
      ),
    },
  });
  return null;
};

export const userService = { getMe, updateMe, changePassword };
