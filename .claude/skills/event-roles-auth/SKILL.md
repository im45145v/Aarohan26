---
name: event-roles-auth
description: Roles, scoped permissions and multi-level admin controls (super admin, event admin per sport, scorer, registration desk, finance, content). Use whenever adding or changing login, sign-up, protected routes, API route handlers, server actions, admin screens, score entry, registration review, exports, payments verification, or anything that reads or writes user data, even if permissions are not mentioned.
---

# Roles, Scopes and Admin Controls

## Principles
1. Authorize on the **server** in every route handler and server action. UI hiding is never security.
2. Deny by default. One central `can(user, permission, scope)` helper; no inline role-string checks.
3. The repo has an authorization matrix test. **Every new endpoint/action adds a matrix row and a test.**
4. Permissions are **scoped**: global, per college, or per event (sport category). An admin for Cricket cannot touch Football.

## Roles (confirm against the existing matrix, then extend)
| Role | Scope | Can |
|---|---|---|
| visitor | public | read public schedule, scores |
| participant | self | favorites, own profile, own registrations |
| captain | own team | manage own team roster |
| scorer | assigned events | enter/update scores for assigned matches |
| event_admin | one or more events | manage that event's fixtures, registrations, teams, results |
| registration_desk | global or per event | review/approve registrations, check-in |
| finance | global | `payments:verify`, `payments:refund`, exports of payment data |
| content_admin | global | announcements, schedule text, TBA content |
| super_admin | global | everything, assign roles and scopes, audit log access |

## Permission strings (examples)
`event:manage`, `fixtures:write`, `scores:write`, `registrations:read`, `registrations:approve`, `registrations:export`, `payments:verify`, `payments:refund`, `announcements:write`, `roles:assign`. A role is a bundle of permissions; a grant = (user, role, scope).

## Rules
- Validate every input with a schema (Zod) at each boundary; never trust client-sent user ids, roles or scopes.
- Only `super_admin` assigns roles; no one can escalate their own permissions.
- Audit log (actor, action, target, before/after, timestamp) for score edits, approvals, payment changes, role grants, exports.
- Personal data (phone, email, roll no) visible only to the owner and roles with `registrations:read` in scope; exports require `registrations:export` and are logged.
- Secrets only via env vars; keep `.env.example` names only.
