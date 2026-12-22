import { randomInt, createHmac, timingSafeEqual } from "crypto";
import config from "../../config";
import { prisma } from "../../lib/prisma";
import {
  IForgotPassword,
  IGoogleLogin,
  Ilogin,
  IPendingRegistration,
  IRegisterUser,
  IResetPassword,
  IVerifyEmail,
} from "./auth.interface";
import bcrypt from "bcryptjs";
import { redisClient } from "../../lib/redis";
import {
  sendForgotPasswordEmail,
  sendResetPasswordSuccessEmail,
  sendVerificationEmail,
  sendWelcomeEmail,
} from "../../utils/sendVerificationEmail";
import { jwtUtilis } from "../../utils/jwt";
import { googleClient } from "../../lib/googleAuth";
import { AuthProvider } from "../../generated/prisma/enums";
import { TokenPayload } from "google-auth-library";

const pendingRegisterUserIntoDB = async (payload: IRegisterUser) => {
  const { name, email, password, phone } = payload;

  const normalizeEmail = email.trim().toLowerCase();
  const isUserExists = await prisma.user.findUnique({
    where: { email },
  });
  if (isUserExists) {
    throw new Error("User already exists");
  }

  const hashPassword = await bcrypt.hash(
    password,
    Number(config.bcrypt_salt_rounds),
  );

  const otp = randomInt(100000, 1000000).toString();

  if (!config.otp_secret) {
    throw new Error("Invalid OTP");
  }

  const otpHash = createHmac("sha256", config.otp_secret)
    .update(otp)
    .digest("hex");

  const pendingRegisterUser: IPendingRegistration = {
    name,
    email: normalizeEmail,
    phone,
    passwordHash: hashPassword,
    otpHash,
  };

  const redisKey = `workspace:pending-registration:${normalizeEmail}`;

  await redisClient.set(redisKey, JSON.stringify(pendingRegisterUser), {
    EX: 300,
  });
  try {
    await sendVerificationEmail(email, name, otp);
  } catch (error) {
    await redisClient.del(redisKey);
    throw new Error("Verification Failed");
  }
  return {
    email: normalizeEmail,
    message: "OTP sent your email.Please verify your email",
  };
};

const verifyEmailAndCreateUserIntoDB = async (payload: IVerifyEmail) => {
  const { email, otp } = payload;
  const normalizeEmail = email.trim().toLowerCase();
  const redisKey = `workspace:pending-registration:${normalizeEmail}`;

  const pendingData = await redisClient.get(redisKey);

  if (!pendingData) {
    throw new Error("Registration expired or not found");
  }

  const pendingRegistration: IPendingRegistration = JSON.parse(
    pendingData as string,
  );

  const incomingOtpHash = createHmac("sha256", config.otp_secret)
    .update(otp)
    .digest("hex");

  const isOtpValid =
    incomingOtpHash.length === pendingRegistration.otpHash.length &&
    timingSafeEqual(
      Buffer.from(incomingOtpHash, "hex"),
      Buffer.from(pendingRegistration.otpHash, "hex"),
    );

  if (!isOtpValid) {
    throw new Error("Invalid OTP");
  }

  const result = await prisma.user.create({
    data: {
      name: pendingRegistration.name,
      email: pendingRegistration.email,
      phone: pendingRegistration.phone,
      passwordHash: pendingRegistration.passwordHash,
      emailVerifiedAt: new Date(),
    },
    omit: {
      passwordHash: true,
    },
  });
  await redisClient.del(redisKey);
  return result;
};

const loginUserIntoDB = async (payload: Ilogin) => {
  const { email, password } = payload;
  const normalizeEmail = email.trim().toLowerCase();
  const isUserExists = await prisma.user.findUnique({
    where: { email: normalizeEmail },
  });

  if (!isUserExists) {
    throw new Error("Invalid email");
  }

  if (isUserExists.status === "SUSPENDED") {
    throw new Error("User is suspended.Please contact support ");
  }
  if (!isUserExists.emailVerifiedAt) {
    throw new Error("Please verify your email");
  }

  const isPasswordMatched = await bcrypt.compare(
    password,
    isUserExists.passwordHash,
  );
  if (!isPasswordMatched) {
    throw new Error("Invalid email or password");
  }
  // first time user login welcome message

  const isFirstLogin = !isUserExists.lastLoginAt;
  await prisma.user.update({
    where: { id: isUserExists.id },
    data: {
      lastLoginAt: new Date(),
    },
  });
  if (isFirstLogin) {
    const userName = isUserExists.name || isUserExists.email.split("@")[0];

    sendWelcomeEmail(isUserExists.email, userName).catch((err: unknown) => {
      console.error("Failed to send welcome email:", err);
    });
  }
  // create jwt
  const jwtPayload = {
    id: isUserExists.id,
    email: isUserExists.email,
  };
  // create access token
  const accessToken = jwtUtilis.createToken(
    jwtPayload,
    config.jwt_access_secret as string,
    config.jwt_access_expire_in as string,
  );
  const refreshToken = jwtUtilis.createToken(
    jwtPayload,
    config.jwt_refresh_secret as string,
    config.jwt_refresh_expire_in,
  );
  return {
    accessToken,
    refreshToken,
    result: {
      id: isUserExists.id,
      email: isUserExists.email,
      avatarURL: isUserExists.avatarUrl,
    },
  };
};

const forgotPasswordIntoDB = async (payload: IForgotPassword) => {
  const { email } = payload;
  const normalizeEmail = email.trim().toLowerCase();
  const isUserExists = await prisma.user.findUnique({
    where: { email: normalizeEmail },
    include: {
      authAccounts: true,
    },
  });
  if (!isUserExists) {
    throw new Error("User does not exists");
  }

  if (!isUserExists.emailVerifiedAt) {
    throw new Error("Please verify your email");
  }
  if (isUserExists.status === "SUSPENDED") {
    throw new Error("User is suspend.Please contact support");
  }
  const isGoogleUser = isUserExists.authAccounts.some((account) => {
    return account.provider === "GOOGLE";
  });

  if (isGoogleUser && !isUserExists.passwordHash) {
    throw new Error("User has account with google");
  }

  const otp = randomInt(100000, 1000000).toString();
  const redisKey = `workspace:forgot-password:${isUserExists.email}`;
  await redisClient.set(redisKey, otp, {
    expiration: {
      type: "EX",
      value: 5 * 60,
    },
  });
  try {
    await sendForgotPasswordEmail(isUserExists.email, isUserExists.name, otp);
  } catch (error) {
    await redisClient.del(redisKey);
    console.log("Failed to send code");
  }
  return {
    email: isUserExists.email,
  };
};

const resetPasswordIntoDB = async (payload: IResetPassword) => {
  const { email, newPassword, otp } = payload;
  const normalizeEmail = email.trim().toLowerCase();
  const redisKey = `workspace:forgot-password:${normalizeEmail}`;
  const savedOtp = await redisClient.get(redisKey);
  if (!savedOtp) {
    throw new Error("OTP has expired or is invalid");
  }
  if (savedOtp !== otp) {
    throw new Error("Invalid otp");
  }

  const isUserExists = await prisma.user.findUnique({
    where: { email: normalizeEmail },
  });
  if (!isUserExists) {
    throw new Error("User not found");
  }
  const hashPassword = await bcrypt.hash(
    newPassword,
    Number(config.bcrypt_salt_rounds),
  );

  await prisma.user.update({
    where: { email: normalizeEmail },
    data: {
      passwordHash: hashPassword,
    },
  });
  try {
    await sendResetPasswordSuccessEmail(isUserExists.name, isUserExists.email);
  } catch (error) {
    redisClient.del(redisKey);
    console.log("Failed to send code");
  }
};

const getMyProfileIntoDB = async (userId: string) => {
  const result = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      avatarUrl: true,
      status: true,
      emailVerifiedAt: true,
      email: true,
      lastLoginAt: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  if (!result) {
    throw new Error("User not found");
  }

  return result;
};

const googleLoginIntoDB = async (payload: IGoogleLogin) => {
  let googleUser: TokenPayload | null | undefined = null;

  try {
    const ticket = await googleClient.verifyIdToken({
      idToken: payload.idToken,
      audience: config.google_client_id,
    });
    googleUser = ticket.getPayload();
  } catch (error) {
    console.log("Google Verification Error:", error);
  }

  // validation check
  if (!googleUser || !googleUser.email) {
    throw new Error("Invalid Google token or email missing");
  }

  const email = googleUser.email;
  const googleId = googleUser.sub;
  const firstName = googleUser.given_name || googleUser.name || "GOOGLE USER";
  const lastName = googleUser.family_name || "";
  const picture = googleUser.picture;

  // find user in db
  let user = await prisma.user.findUnique({
    where: { email },
    include: {
      authAccounts: true,
    },
  });

  const hasCredential = user?.authAccounts.some(
    (account) => account.provider === AuthProvider.CREDENTIAL,
  );
  if (hasCredential) {
    throw new Error(
      "An account already exists with this email. Please login using your password.",
    );
  }

  // if does not exist then create user and authAccount
  if (!user) {
    user = await prisma.user.create({
      data: {
        email,
        name: `${firstName} ${lastName}`.trim(),
        avatarUrl: picture,
        emailVerifiedAt: new Date(),
        lastLoginAt: new Date(),
        authAccounts: {
          create: {
            provider: AuthProvider.GOOGLE,
            providerAccountId: googleId,
          },
        },
      },
      include: {
        authAccounts: true,
      },
    });
  } else {
    // existing Google user: update lastLoginAt
    user = await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
      include: {
        authAccounts: true,
      },
    });
  }

  const jwtPayload = {
    userId: user.id,
    email: user.email,
  };

  const accessToken = jwtUtilis.createToken(
    jwtPayload,
    config.jwt_access_secret as string,
    config.jwt_access_expire_in as string,
  );

  const refreshToken = jwtUtilis.createToken(
    jwtPayload,
    config.jwt_refresh_secret,
    config.jwt_refresh_expire_in,
  );

  return {
    accessToken,
    refreshToken,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      avatarUrl: user.avatarUrl,
      status: user.status,
      emailVerifiedAt: user.emailVerifiedAt,
      lastLoginAt: user.lastLoginAt,
    },
  };
};

export const authService = {
  pendingRegisterUserIntoDB,
  verifyEmailAndCreateUserIntoDB,
  loginUserIntoDB,
  forgotPasswordIntoDB,
  resetPasswordIntoDB,
  getMyProfileIntoDB,
  googleLoginIntoDB,
};
