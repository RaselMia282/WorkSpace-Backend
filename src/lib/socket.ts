import type { Server as HttpServer } from "node:http";
import { Server, type Socket } from "socket.io";
import { z } from "zod";
import config from "../config";
import { jwtUtilis } from "../utils/jwt";
import { prisma } from "./prisma";

// Rooms: user:<id> for personal notifications, org:<id> and project:<id> for live updates.
export const rooms = {
  user: (id: string) => `user:${id}`,
  organization: (id: string) => `org:${id}`,
  project: (id: string) => `project:${id}`,
};

type RoomAuthorizer = (
  userId: string,
  payload: unknown,
) => Promise<string | null>;

let io: Server | null = null;
const roomAuthorizers = new Map<string, RoomAuthorizer>();

// Feature modules register how a socket may join their rooms (e.g. "project:join").
export const registerRoomAuthorizer = (
  event: string,
  authorize: RoomAuthorizer,
) => {
  roomAuthorizers.set(event, authorize);
};

const readCookie = (header: string | undefined, name: string) =>
  header
    ?.split(";")
    .map((part) => part.trim().split("="))
    .find(([key]) => key === name)?.[1];

const authenticate = async (socket: Socket) => {
  const authHeader = socket.handshake.headers.authorization?.replace(
    /^Bearer\s+/i,
    "",
  );
  const token =
    (socket.handshake.auth?.token as string | undefined) ??
    authHeader ??
    readCookie(socket.handshake.headers.cookie, "accessToken");
  if (!token || !config.jwt_access_secret) return null;
  try {
    const payload = jwtUtilis.verifyToken(
      decodeURIComponent(token),
      config.jwt_access_secret,
    );
    if (!z.uuid().safeParse(payload.id).success) return null;
    const user = await prisma.user.findUnique({
      where: { id: payload.id, email: payload.email, deletedAt: null },
      select: { id: true, status: true },
    });
    return user?.status === "ACTIVE" ? user.id : null;
  } catch {
    return null;
  }
};

const organizationJoinSchema = z.object({ organizationId: z.uuid() });

registerRoomAuthorizer("organization:join", async (userId, payload) => {
  const parsed = organizationJoinSchema.safeParse(payload);
  if (!parsed.success) return null;
  const member = await prisma.organizationMember.findUnique({
    where: {
      organizationId_userId: {
        organizationId: parsed.data.organizationId,
        userId,
      },
      status: "ACTIVE",
      organization: { deletedAt: null },
    },
    select: { id: true },
  });
  return member ? rooms.organization(parsed.data.organizationId) : null;
});

export const initSocket = (server: HttpServer) => {
  io = new Server(server, {
    cors: {
      origin: config.cors_origins.length ? config.cors_origins : true,
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    const userId = await authenticate(socket);
    if (!userId) return next(new Error("UNAUTHORIZED"));
    socket.data.userId = userId;
    next();
  });

  io.on("connection", (socket) => {
    const userId = socket.data.userId as string;
    socket.join(rooms.user(userId));
    socket.emit("connected", { userId });

    for (const [event, authorize] of roomAuthorizers) {
      socket.on(event, async (payload, ack?: (result: unknown) => void) => {
        const room = await authorize(userId, payload).catch(() => null);
        if (room) socket.join(room);
        ack?.(room ? { ok: true, room } : { ok: false, code: "FORBIDDEN" });
      });
    }

    socket.on("room:leave", (room: unknown) => {
      if (typeof room === "string" && room !== rooms.user(userId)) {
        socket.leave(room);
      }
    });
  });

  return io;
};

// Emitting is best effort: without a socket server (tests, scripts) it is a no-op.
export const emitToUser = (userId: string, event: string, data: unknown) => {
  io?.to(rooms.user(userId)).emit(event, data);
};

export const emitToProject = (
  projectId: string,
  event: string,
  data: unknown,
) => {
  io?.to(rooms.project(projectId)).emit(event, data);
};

export const emitToOrganization = (
  organizationId: string,
  event: string,
  data: unknown,
) => {
  io?.to(rooms.organization(organizationId)).emit(event, data);
};
