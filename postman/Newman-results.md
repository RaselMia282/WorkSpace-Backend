# WorkSpace · Organization members and invitations

**Passed** · 11 of 11 endpoints · 45 HTTP requests · 90 assertions · 0 failures

Postman Newman 6.2.3 ran the local Express app at commit `091a45e` on 22 Dec 2026 at 17:22 (Dhaka). All six repository migrations were applied to an isolated PostgreSQL database. The run used two temporary verified accounts and captured four emails on a local SMTP server. Delivery to external inboxes was not tested.

The run produced 32 successful responses and 13 expected rejections. It verified the final REMOVED membership and the soft deletion of the test organization in PostgreSQL.

## Repeating the test in Postman

1. Use a disposable local server with an isolated, migrated database and a test mail catcher. Import both JSON files and select **WorkSpace local test**. Set `baseUrl` to the server URL including `/api/v1`.
2. Set `ownerEmail`, `ownerPassword`, `guestEmail` and `guestPassword` locally for two different verified test users. Keep the cookie jar and variable persistence enabled. Do not sync secrets.
3. Run **01 Create and invite**. It creates a temporary organization. Copy the three codes from the guest inbox in arrival order into `revokedCode`, `replacedCode` and `validCode`.
4. Run **02 Accept and manage members**. Put the fourth code into `rejoinCode`.
5. Run **03 Rejoin and leave**. It soft deletes the temporary organization. Clear the environment values and test cookies afterward.

## HTTP results

The paths below are relative to `/api/v1`. No account details, invitation codes or cookies are stored here.

| # | Check | Method | Path | Expected | Actual | ms |
|--:|---|---|---|--:|--:|--:|
| 1 | Sign in as owner | POST | `/auth/login` | 200 | 200 | 59 |
| 2 | Create test organization | POST | `/organizations` | 201 | 201 | 19 |
| 3 | Block the last owner from leaving | POST | `/organizations/{organizationId}/leave` | 409 | 409 | 15 |
| 4 | Send a member invitation | POST | `/organizations/{organizationId}/invitations` | 201 | 201 | 167 |
| 5 | Reject a duplicate pending invitation | POST | `/organizations/{organizationId}/invitations` | 409 | 409 | 15 |
| 6 | List invitations without exposing codes | GET | `/organizations/{organizationId}/invitations?page=1&limit=10` | 200 | 200 | 13 |
| 7 | Revoke the first invitation | DELETE | `/organizations/{organizationId}/invitations/{invitationId}` | 200 | 200 | 9 |
| 8 | Send another invitation | POST | `/organizations/{organizationId}/invitations` | 201 | 201 | 120 |
| 9 | Resend with a new code | POST | `/organizations/{organizationId}/invitations/{invitationId}/resend` | 200 | 200 | 119 |
| 10 | Sign in as owner | POST | `/auth/login` | 200 | 200 | 20 |
| 11 | Reject a different account | POST | `/invitations/accept` | 403 | 403 | 9 |
| 12 | Sign in as guest | POST | `/auth/login` | 200 | 200 | 13 |
| 13 | Invitation alone grants no roster access | GET | `/organizations/{organizationId}/members` | 404 | 404 | 4 |
| 14 | Reject the revoked code | POST | `/invitations/accept` | 400 | 400 | 8 |
| 15 | Reject the old code after resend | POST | `/invitations/accept` | 400 | 400 | 5 |
| 16 | Accept as the invited user | POST | `/invitations/accept` | 200 | 200 | 14 |
| 17 | Reject a second acceptance | POST | `/invitations/accept` | 400 | 400 | 7 |
| 18 | List members with pagination | GET | `/organizations/{organizationId}/members?page=1&limit=1` | 200 | 200 | 12 |
| 19 | Get member details | GET | `/organizations/{organizationId}/members/{memberId}` | 200 | 200 | 7 |
| 20 | Deny self promotion | PATCH | `/organizations/{organizationId}/members/{memberId}/role` | 403 | 403 | 5 |
| 21 | Deny member access to invitations | GET | `/organizations/{organizationId}/invitations` | 403 | 403 | 4 |
| 22 | Sign in as owner | POST | `/auth/login` | 200 | 200 | 9 |
| 23 | Disallow OWNER via role update | PATCH | `/organizations/{organizationId}/members/{memberId}/role` | 400 | 400 | 4 |
| 24 | Promote to ADMIN | PATCH | `/organizations/{organizationId}/members/{memberId}/role` | 200 | 200 | 9 |
| 25 | Sign in as guest | POST | `/auth/login` | 200 | 200 | 8 |
| 26 | Admin can list invitations | GET | `/organizations/{organizationId}/invitations` | 200 | 200 | 6 |
| 27 | Sign in as owner | POST | `/auth/login` | 200 | 200 | 9 |
| 28 | Change role back to MEMBER | PATCH | `/organizations/{organizationId}/members/{memberId}/role` | 200 | 200 | 7 |
| 29 | Suspend the member | PATCH | `/organizations/{organizationId}/members/{memberId}/status` | 200 | 200 | 6 |
| 30 | Sign in as guest | POST | `/auth/login` | 200 | 200 | 7 |
| 31 | Suspended member loses access | GET | `/organizations/{organizationId}/members` | 404 | 404 | 2 |
| 32 | Sign in as owner | POST | `/auth/login` | 200 | 200 | 7 |
| 33 | Reactivate the member | PATCH | `/organizations/{organizationId}/members/{memberId}/status` | 200 | 200 | 8 |
| 34 | Remove the member | DELETE | `/organizations/{organizationId}/members/{memberId}` | 200 | 200 | 7 |
| 35 | Sign in as guest | POST | `/auth/login` | 200 | 200 | 7 |
| 36 | Removed member loses access | GET | `/organizations/{organizationId}/members` | 404 | 404 | 3 |
| 37 | Sign in as owner | POST | `/auth/login` | 200 | 200 | 7 |
| 38 | Invite the former member to rejoin | POST | `/organizations/{organizationId}/invitations` | 201 | 201 | 117 |
| 39 | Sign in as guest | POST | `/auth/login` | 200 | 200 | 13 |
| 40 | Rejoin with the original membership ID | POST | `/invitations/accept` | 200 | 200 | 6 |
| 41 | Leave the organization | POST | `/organizations/{organizationId}/leave` | 200 | 200 | 6 |
| 42 | Former member no longer sees the roster | GET | `/organizations/{organizationId}/members` | 404 | 404 | 2 |
| 43 | Sign in as owner | POST | `/auth/login` | 200 | 200 | 7 |
| 44 | Only the owner remains | GET | `/organizations/{organizationId}/members` | 200 | 200 | 6 |
| 45 | Soft delete the temporary organization | DELETE | `/organizations/{organizationId}` | 200 | 200 | 5 |
