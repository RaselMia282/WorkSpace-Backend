# WorkSpace API reference

Base URL: `/api/v1`. Authentication: the `accessToken` cookie set at login, or `Authorization: Bearer <token>` (the header wins when both are sent). `:org` stands for `:organizationId`. Lists accept `page` (default 1) and `limit` (default 20, maximum 100).

Permissions: **R** = active organization member, **A** = OWNER or ADMIN, **O** = OWNER, **V/C/M** = project view, contribute or manage (see the README).

## Auth and user

| Method | Path | Access | Notes |
|---|---|---|---|
| POST | `/auth/registration` | public | Sends an email OTP (Redis and SMTP) |
| POST | `/auth/verify-email` | public | `{ email, otp }` creates the user |
| POST | `/auth/login` | public | Sets the `accessToken` and `refreshToken` cookies |
| POST | `/auth/google-login` | public | `{ idToken }` |
| POST | `/auth/refresh-token` | refresh cookie or `{ refreshToken }` | Rotates both cookies |
| POST | `/auth/forgot-password`, `/auth/reset-password` | public | OTP flow |
| POST | `/auth/logout` | – | Clears cookies |
| GET/POST | `/auth/me` | auth | Profile |
| GET / PATCH | `/users/me` | auth | Profile with organizations / `{ name, avatarUrl, phone }` |
| PATCH | `/users/me/password` | auth | `{ currentPassword, newPassword }` |

## Organizations, members, invitations, workspaces (existing modules)

| Method | Path | Access |
|---|---|---|
| POST / GET | `/organizations` | auth |
| GET / PATCH / DELETE | `/organizations/:org` | R / A / O |
| POST | `/organizations/:org/transfer-owner` | O |
| GET | `/organizations/:org/members[/:memberId]` | R |
| PATCH | `/organizations/:org/members/:memberId/role` / `status` | O / A |
| DELETE | `/organizations/:org/members/:memberId` | A |
| POST | `/organizations/:org/leave` | R |
| POST / GET | `/organizations/:org/invitations` | A |
| POST | `/organizations/:org/invitations/:invitationId/resend` | A |
| DELETE | `/organizations/:org/invitations/:invitationId` | A |
| POST | `/invitations/accept` | auth |
| POST / GET | `/organizations/:org/workspaces` | A / R |
| GET / PATCH / DELETE | `/organizations/:org/workspaces/:workspaceId` | R / A / A |

## Projects and project members

| Method | Path | Access | Body / query |
|---|---|---|---|
| POST | `/organizations/:org/workspaces/:workspaceId/projects` | A | `name, projectKey?, description?, status?, visibility?, startDate?, dueDate?` |
| GET | `/organizations/:org/workspaces/:workspaceId/projects` | R | same filters as below |
| GET | `/organizations/:org/projects` | R | `workspaceId, status, visibility, search, mine, includeArchived, sortBy, sortOrder` |
| GET | `/organizations/:org/projects/:projectId` | V | includes `taskCounts` and `permissions` |
| PATCH | `/organizations/:org/projects/:projectId` | M | any project field |
| DELETE | `/organizations/:org/projects/:projectId` | M | archives the project |
| POST | `/organizations/:org/projects/:projectId/restore` | M | |
| GET | `/organizations/:org/projects/:projectId/activity` | V | |
| GET / POST | `/organizations/:org/projects/:projectId/members` | V / M | `{ userId, role }` |
| PATCH / DELETE | `/organizations/:org/projects/:projectId/members/:memberId` | M (members may leave) | `{ role }` |

## Milestones

| Method | Path | Access |
|---|---|---|
| GET / POST | `/organizations/:org/projects/:projectId/milestones` | V / M |
| GET / PATCH / DELETE | `/organizations/:org/projects/:projectId/milestones/:milestoneId` | V / M / M |

## Tasks, Kanban and assignees

| Method | Path | Access | Notes |
|---|---|---|---|
| POST | `/organizations/:org/projects/:projectId/tasks` | C | `title, description?, status?, priority?, milestoneId?, parentTaskId?, startDate?, dueDate?, assigneeIds?, labelIds?` |
| GET | `/organizations/:org/projects/:projectId/tasks` | V | `status=TODO,DONE`, `priority`, `milestoneId`, `assigneeId` (uuid or `me`), `labelId`, `search`, `dueFrom`, `dueTo`, `overdue`, `parentTaskId`, `topLevel`, `includeArchived`, `sortBy`, `sortOrder` |
| GET | `/organizations/:org/projects/:projectId/board` | V | Kanban columns; filters `priority, milestoneId, assigneeId, labelId, search` |
| GET | `/organizations/:org/tasks/my` | R | My open tasks; `status, priority, projectId, overdue, dueFrom, dueTo, includeDone` |
| GET / PATCH | `/organizations/:org/tasks/:taskId` | V / C | Status changes are validated |
| PATCH | `/organizations/:org/tasks/:taskId/move` | C | `{ status?, position }` (Kanban drag and drop) |
| DELETE | `/organizations/:org/tasks/:taskId` | creator or M | Archives the task and its subtasks |
| POST | `/organizations/:org/tasks/:taskId/restore` | creator or M | |
| GET | `/organizations/:org/tasks/:taskId/subtasks` | V | |
| GET / POST | `/organizations/:org/tasks/:taskId/assignees` | V / C | `{ userIds: [] }` |
| DELETE | `/organizations/:org/tasks/:taskId/assignees/:userId` | C | |

## Comments, labels, attachments

| Method | Path | Access | Notes |
|---|---|---|---|
| GET / POST | `/organizations/:org/tasks/:taskId/comments` | V / C | `{ content }` |
| PATCH | `/organizations/:org/tasks/:taskId/comments/:commentId` | author | |
| DELETE | `/organizations/:org/tasks/:taskId/comments/:commentId` | author or M | soft delete |
| GET / POST | `/organizations/:org/labels` | R | `{ name, color: "#RRGGBB" }` |
| PATCH / DELETE | `/organizations/:org/labels/:labelId` | creator or A | |
| GET / POST | `/organizations/:org/tasks/:taskId/labels` | V / C | `{ labelIds: [] }` |
| DELETE | `/organizations/:org/tasks/:taskId/labels/:labelId` | C | |
| POST | `/organizations/:org/tasks/:taskId/attachments` | C | multipart field `file`; 10 MB; allowlisted types |
| GET | `/organizations/:org/tasks/:taskId/attachments[/:attachmentId]` | V | |
| GET | `/organizations/:org/tasks/:taskId/attachments/:attachmentId/download` | V | file stream or redirect |
| DELETE | `/organizations/:org/tasks/:taskId/attachments/:attachmentId` | uploader or M | |

## Notifications and activity

| Method | Path | Access | Notes |
|---|---|---|---|
| GET | `/notifications` | auth | `organizationId, type, unread`; returns `unreadCount` |
| GET | `/notifications/unread-count` | auth | `organizationId?` |
| PATCH | `/notifications/:notificationId/read` | owner of the notification | |
| PATCH | `/notifications/read-all` | auth | `{ organizationId? }` |
| DELETE | `/notifications/:notificationId` | owner of the notification | |
| GET | `/organizations/:org/activity-logs` | A | `entityType, entityId, actorId, projectId, action, from, to` |

## AI

| Method | Path | Access | Notes |
|---|---|---|---|
| POST | `/organizations/:org/ai/task-description` | C on the project | `{ projectId, title, instructions? }` |
| POST | `/organizations/:org/ai/project-breakdown` | R (M when `projectId` is given) | `{ projectId?, projectName, projectDescription, startDate?, deadline, teamSize? }` |
| POST | `/organizations/:org/ai/project-breakdown/apply` | M | `{ generationId, projectId, createMilestones?, phases }`; one apply per plan |
| GET | `/organizations/:org/ai/generations[/:generationId]` | own history | `feature`; includes hourly usage |

Errors: `429 AI_RATE_LIMITED`, `502 AI_GENERATION_FAILED`, `503 AI_NOT_CONFIGURED`.

## Dashboard and reports

| Method | Path | Access |
|---|---|---|
| GET | `/organizations/:org/dashboard?workspaceId=&trendDays=14` | R |
| GET | `/organizations/:org/projects/:projectId/analytics?weeks=8` | V |
| GET | `/organizations/:org/reports/projects?workspaceId=&status=` | R |

## Common error codes

`VALIDATION_ERROR` 400 · `UNAUTHORIZED` 401 · `FORBIDDEN` 403 · `NOT_FOUND` / `PROJECT_NOT_FOUND` / `TASK_NOT_FOUND` 404 · `CONFLICT`, `PROJECT_ARCHIVED`, `TASK_ARCHIVED`, `INVALID_STATUS_TRANSITION`, `SUBTASKS_INCOMPLETE`, `LAST_MANAGER` 409 · `FILE_TOO_LARGE` 413 · `UNSUPPORTED_FILE_TYPE` 415 · `AI_RATE_LIMITED` 429.
