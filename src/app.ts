import express, { Application, Request, Response } from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import cookieParser from "cookie-parser";
import config from "./config";
import { authRoutes } from "./modules/auth/auth.routes";
import { userRoutes } from "./modules/user/user.routes";
import { workspaceRoutes } from "./modules/workspace/workspace.routes";
import { organizationRoutes } from "./modules/organization/organization.routes";
import { invitationRoutes } from "./modules/organizationInvitation/organizationInvitation.routes";
import { notificationRoutes } from "./modules/notification/notification.routes";
import { apiErrorHandler, notFoundHandler } from "./utils/apiError";

const app: Application = express();

app.use(helmet());
app.use(
  cors({
    // CORS_ORIGIN is a comma separated allow list; unset reflects the request origin.
    origin: config.cors_origins.length ? config.cors_origins : true,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);
if (process.env.NODE_ENV !== "test") app.use(morgan("dev"));

app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

app.get("/", (req: Request, res: Response) => {
  res.send("Work-Space is running smoothly");
});

app.get("/api/v1/health", (req: Request, res: Response) => {
  res.json({ success: true, status: "ok", timestamp: new Date() });
});

app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/users", userRoutes);
app.use("/api/v1/organizations", workspaceRoutes);
app.use("/api/v1/organizations", organizationRoutes);
app.use("/api/v1/invitations", invitationRoutes);
app.use("/api/v1/notifications", notificationRoutes);

app.use(notFoundHandler);
app.use(apiErrorHandler);

export default app;
