import config from "../../config";
import { transporter } from "../../lib/nodemailer";

export const sendInvitationEmail = async (
  email: string,
  organizationName: string,
  token: string,
  expiresAt: Date,
) => {
  await transporter.sendMail({
    from: config.smtp_user,
    to: email,
    subject: "Your WorkSpace organization invitation",
    text: [
      `You have been invited to join ${organizationName} on WorkSpace.`,
      "Sign in with this email address and enter the invitation code below.",
      "",
      token,
      "",
      `This code expires at ${expiresAt.toISOString()}. Keep it private.`,
      "If you weren't expecting this invitation, you can ignore this email.",
    ].join("\n"),
  });
};
