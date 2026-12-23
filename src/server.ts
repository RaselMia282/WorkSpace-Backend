import http from "node:http";
import app from "./app";
import config from "./config";
import { prisma } from "./lib/prisma";
import { transporter } from "./lib/nodemailer";
import { redisClient } from "./lib/redis";
import { initSocket } from "./lib/socket";
import { startDeadlineReminderJob } from "./jobs/deadlineReminder.job";

const server = http.createServer(app);
initSocket(server);

// Redis and SMTP back registration and password reset only: the API stays up without them.
let redisErrorLogged = false;
redisClient.on("error", (error: Error) => {
  if (redisErrorLogged) return;
  redisErrorLogged = true;
  console.error("Redis error:", error.message);
});
redisClient.on("ready", () => {
  redisErrorLogged = false;
});

async function main() {
  server.listen(config.port, () => {
    console.log(`WorkSpace server is running ${config.port}`);
  });
  startDeadlineReminderJob();

  redisClient
    .connect()
    .then(() => console.log("Redis connected successfully"))
    .catch((error: Error) =>
      console.error("Redis connection failed:", error.message),
    );
  transporter
    .verify()
    .then(() => console.log("Nodemailer connected successfully"))
    .catch((error: Error) =>
      console.error("Nodemailer connection failed:", error.message),
    );
}

const shutdown = (signal: string) => {
  console.log(`${signal} received, shutting down`);
  server.close(async () => {
    await prisma.$disconnect().catch(() => undefined);
    if (redisClient.isOpen) await redisClient.quit().catch(() => undefined);
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref();
};
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));

main();

export { server };
