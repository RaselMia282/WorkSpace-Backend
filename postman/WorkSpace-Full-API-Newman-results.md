# WorkSpace · Full API run

**Passed** · 105 requests · 253 assertions · 0 failures

Newman 6 ran `WorkSpace-Full-API.postman_collection.json` against the local Express app on 23 Dec 2026. The database was an isolated PostgreSQL 18 instance with every repository migration applied and `npm run seed` data. `AI_PROVIDER=mock` was set, local disk storage was used, and Redis and SMTP were unavailable. A second run on the same database also passed, which shows the collection can be repeated. The server logged no 5xx responses.

Of the 105 responses, 79 succeeded and 26 were expected rejections. The rejections cover permission, validation, tenant isolation and workflow rules.

| Folder | Requests | Expected rejections | Assertions |
|---|--:|--:|--:|
| 00 Health and auth | 9 | 2 | 26 |
| 01 Users and organization | 6 | 1 | 17 |
| 02 Workspaces | 5 | 1 | 11 |
| 03 Projects | 10 | 5 | 23 |
| 04 Project members | 7 | 2 | 15 |
| 05 Milestones | 5 | 1 | 11 |
| 06 Labels | 5 | 2 | 10 |
| 07 Tasks and Kanban | 16 | 4 | 41 |
| 08 Assignees and task labels | 6 | 0 | 14 |
| 09 Comments | 6 | 2 | 13 |
| 10 Attachments | 5 | 0 | 11 |
| 11 Notifications and activity | 8 | 2 | 19 |
| 12 AI | 6 | 2 | 17 |
| 13 Dashboard and reports | 3 | 0 | 9 |
| 14 Archive and restore | 8 | 2 | 16 |

A separate Socket.IO client check confirmed three things. A bad token is rejected (`UNAUTHORIZED`). `project:join` succeeds for a visible project and fails for an unknown one. Creating a task delivers `task:created` to the project room and `notification:new` (TASK_ASSIGNED) to the assignee.

## Repeating the run

```bash
npm run prisma:deploy        # against a test database
npm run seed
AI_PROVIDER=mock npm run dev
npx newman run postman/WorkSpace-Full-API.postman_collection.json \
  -e postman/WorkSpace-Full-API.postman_environment.json
```

Run Newman from the repository root so the attachment fixture path (`postman/fixtures/sample-requirements.txt`) resolves.
