import express, { Application, Request, Response } from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import { authRoutes } from "./modules/auth/auth.routes";
import { workspaceRoutes } from "./modules/workspace/workspace.routes";
import { organizationRoutes } from "./modules/organization/organization.routes";
import { invitationRoutes } from "./modules/organizationInvitation/organizationInvitation.routes";
import { apiErrorHandler } from "./utils/apiError";

const app: Application = express();
app.use(
  cors({
    // origin: allowedOrigins,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);

app.use(express.json());
app.use(cookieParser());

app.get("/", (req: Request, res: Response) => {
  res.send("Work-Space is running smoothly");
});

app.use("/api/v1/auth", authRoutes);
app.use("/api/v1/organizations", workspaceRoutes);
app.use("/api/v1/organizations", organizationRoutes);
app.use("/api/v1/organizations", apiErrorHandler);
app.use("/api/v1/invitations", invitationRoutes, apiErrorHandler);

export default app;
