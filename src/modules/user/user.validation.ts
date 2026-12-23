import z from "zod";

const password = z
  .string()
  .min(8, "Password must be at least 8 characters long")
  .max(128, "Password cannot exceed 128 characters")
  .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
  .regex(/[a-z]/, "Password must contain at least one lowercase letter")
  .regex(/[0-9]/, "Password must contain at least one number");

export const updateProfileSchema = z
  .strictObject({
    name: z.string().trim().min(2).max(100),
    avatarUrl: z.httpUrl().max(2048).nullable(),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9]{10,15}$/, "Please provide a valid phone number")
      .nullable(),
  })
  .partial()
  .refine((body) => Object.keys(body).length > 0, "Provide at least one field");

export const changePasswordSchema = z
  .strictObject({
    currentPassword: z.string().min(1).max(128).optional(),
    newPassword: password,
  })
  .refine((body) => body.currentPassword !== body.newPassword, {
    message: "New password must differ from the current password",
    path: ["newPassword"],
  });
