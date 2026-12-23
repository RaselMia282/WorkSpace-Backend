# WorkSpace Backend

Multi-tenant project management API (modular monolith): Express 5, TypeScript, PostgreSQL and Prisma 7, with Socket.IO for real-time updates. The product requirements are in `WorkSpace_PRD_v1.pdf`.

**One platform. Multiple organizations. Isolated data. Better collaboration.**

## Quick start

```bash
npm install
cp .env.example .env              # fill in DATABASE_URL, JWT secrets, Redis, SMTP
npm run prisma:generate
npm run prisma:deploy             # apply migrations
npm run seed                      # optional: demo users and organizations for Postman
npm run dev                       # http://localhost:8000/api/v1
```

| Script | Purpose |
|---|---|
| `npm run dev` | Start with reload (tsx watch) |
| `npm run build` / `npm start` | Compile to `dist/` and run |
| `npm run type-check` | TypeScript check |
| `npm run prisma:migrate` | Create a migration while developing |
| `npm run prisma:deploy` | Apply migrations (CI and servers) |
| `npm run seed` | Demo data; refuses to run when `NODE_ENV=production` |
| `npm test` | Integration tests (needs `TEST_DATABASE_URL` pointing at a separate migrated database) |

Redis and SMTP are only needed for registration, email verification and password reset. The API keeps running without them.

## Testing in Postman

1. Run `npm run seed`. It creates `owner@`, `admin@`, `member@` and `outsider@workspace.test`, all with the password `Password123`, plus the organizations *WorkSpace Demo* and *Other Company*.
2. Start the API. Without an OpenRouter key, set `AI_PROVIDER=mock` so the AI folder works.
3. Import `postman/WorkSpace-Full-API.postman_collection.json` and `postman/WorkSpace-Full-API.postman_environment.json`, then select the environment.
4. Click **Run collection**. The login requests store each user's token. Every later request uses `Authorization: Bearer {{ownerToken}}` (or admin/member/outsider) and saves the ids it creates for the requests that follow.

The latest run passed 105 requests and 253 assertions: see `postman/WorkSpace-Full-API-Newman-results.md`. The older `postman/WorkSpace.postman_collection.json` still covers the invitation email flow.

## Architecture

```
src/
  app.ts, server.ts         Express app, HTTP + Socket.IO server, deadline job
  config/, lib/             env config, prisma, redis, mailer, socket, storage
  utils/                    ApiError + central handler, pagination, responses
  jobs/                     deadline reminder job
  modules/<name>/           <name>.routes | controller | service | validation | interface
prisma/schema/*.prisma      one file per model; migrations in prisma/migrations
tests/                      node:test integration tests (one file per module)
```

Each module follows the existing convention: Zod validation in the controller, business rules in the service, and errors thrown as `ApiError(status, CODE, message)`. Every response uses the same envelope:

```json
{ "success": true, "statusCode": 200, "message": "...", "data": {}, "pagination": { "page": 1, "limit": 20, "total": 3, "totalPages": 1 } }
{ "success": false, "code": "VALIDATION_ERROR", "message": "Validation failed", "errors": [{ "field": "title", "message": "..." }] }
```

### Tenant isolation and permissions

- Every tenant route is `/api/v1/organizations/:organizationId/...` and checks the caller's **active** membership. A non-member gets `404`.
- Every query filters by `organizationId`. Composite `(id, organizationId)` foreign keys also stop the database itself from linking rows across organizations.
- Project access (`src/modules/project/project.access.ts`):

| Caller | View | Contribute (tasks, comments, files) | Manage (project, members, milestones) |
|---|---|---|---|
| Org OWNER / ADMIN | yes | yes | yes |
| Project MANAGER | yes | yes | yes |
| Project MEMBER | yes | yes | no |
| Project VIEWER | yes | no | no |
| Other org member, ORGANIZATION project | yes | no | no |
| Other org member, PRIVATE project | 404 | no | no |

### Key rules (PRD section 7)

- Task status follows a transition map (`task.constants.ts`): for example, BACKLOG and BLOCKED cannot move straight to DONE. A parent task cannot be DONE while it has open subtasks, and `completedAt` is set and cleared automatically.
- Assignees must be project MANAGERs or MEMBERs who are active in the same organization.
- Archived projects and tasks are read-only until restored. Comments are soft deleted.
- AI output is a suggestion only. A project plan creates tasks only through `.../project-breakdown/apply`, after the user approves it. AI requests are validated, logged in `AIGeneration` and limited per user per hour.
- Attachments accept an allowlist of file types up to 10 MB. Files are stored outside PostgreSQL and served through an authenticated download route.

### Real-time (Socket.IO)

Connect to the API origin with `auth: { token: <accessToken> }`; a Bearer header or the `accessToken` cookie also works. Each socket joins `user:<id>`.

| Client emits (with ack) | Payload | Joins |
|---|---|---|
| `organization:join` | `{ organizationId }` | `org:<id>` |
| `project:join` | `{ organizationId, projectId }` | `project:<id>` |
| `room:leave` | `"project:<id>"` | – |

Server events: `notification:new`, `task:created`, `task:updated`, `task:moved`, `task:archived`, `task:restored`, `task:assignees`, `task:labels`, `comment:created`, `comment:updated`, `comment:deleted`, `attachment:created`, `attachment:deleted`, `board:refresh`.

The full endpoint list is in [docs/API.md](docs/API.md).

## Git branches

Each feature is on its own branch, and each branch builds on the one before it. Merge them in this order:

| # | Branch | Scope |
|--:|---|---|
| 1 | `hasib/schema-project-management` | Prisma models and migrations for PRD 4.6 to 4.17 |
| 2 | `hasib/core-foundation-fixes` | Central errors, server start, auth and workspace fixes, user profile |
| 3 | `hasib/activity-notification-realtime` | Activity log, notifications, Socket.IO |
| 4 | `hasib/project-module` | Projects, project members, access policy |
| 5 | `hasib/milestone-module` | Milestones with progress |
| 6 | `hasib/task-kanban-module` | Tasks, Kanban, assignees, deadline reminders |
| 7 | `hasib/comment-label-module` | Comments, labels, task labels |
| 8 | `hasib/attachment-module` | File uploads (local or Cloudinary) |
| 9 | `hasib/ai-module` | AI task description and project breakdown |
| 10 | `hasib/dashboard-analytics` | Dashboard, project analytics, reports |
| 11 | `hasib/postman-docs-seed` | Postman collection, seed data, documentation |
