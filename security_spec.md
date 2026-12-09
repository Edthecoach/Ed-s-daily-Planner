# Security Specification — Cadence Personal Planner

## 1. Data Invariants

1. **Strict Tenant Isolation**: Every document in `/userSettings/{userId}`, `/areas/{areaId}`, and `/tasks/{taskId}` is private to a single verified Google-authenticated user (`request.auth.uid` with `request.auth.token.email_verified == true`). No user may read, list, create, update, or delete another user's settings, areas, or tasks.
2. **Schema & Volumetric Boundaries**: Every write must pass strict `hasAll` and `hasOnly` key checks, exact type checks, regex ID validation (`^[a-zA-Z0-9_\-]+$`), and string `.size()` bounds matching `firebase-blueprint.json`.
3. **Single-Level Subtask Nesting**: A task with a non-null `parentId` must reference an existing top-level task (`parent.parentId == null`) owned by the same user (`parent.ownerId == request.auth.uid`).
4. **Relational Area Integrity**: A task with a non-null `areaId` must reference an existing area document in `/areas/{areaId}` owned by the same user (`area.ownerId == request.auth.uid`).
5. **Temporal & Identity Immutability**: `id`, `ownerId`/`uid`, `parentId`, and `createdAt` are immutable after creation. `createdAt` (on create) and `updatedAt` (on create and update) must strictly equal `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Payload 1 (Identity Spoofing on Task Create)**: `ownerId: "victim-user-999"` while authenticated as `"attacker-user-1"`.
2. **Payload 2 (Unverified Email Write)**: Valid task payload sent by an authenticated token where `email_verified: false`.
3. **Payload 3 (Shadow Field Injection on Area Update)**: Area update containing an undeclared field `"isSuperAdmin": true`.
4. **Payload 4 (Path Variable ID Poisoning)**: Creating an area at `/areas/bad$id!with*spaces` or a 200-char ID string.
5. **Payload 5 (Title Resource Exhaustion / Denial of Wallet)**: Task creation with a `title` string of 10,000 characters (exceeds `maxLength: 300`).
6. **Payload 6 (Cross-Tenant Area Linkage)**: Creating a task whose `areaId` points to an area owned by a different user.
7. **Payload 7 (Orphaned Subtask Creation)**: Creating a subtask whose `parentId` does not exist in `/tasks/{taskId}`.
8. **Payload 8 (Multi-Level Subtask Nesting Bypass)**: Creating a subtask whose `parentId` references another subtask (`parent.parentId != null`).
9. **Payload 9 (Temporal Forgery)**: Creating or updating a task with a backdated client timestamp (`createdAt != request.time` or `updatedAt != request.time`).
10. **Payload 10 (Immutable Field Mutation)**: Updating an existing task to change `ownerId` or `createdAt`.
11. **Payload 11 (Invalid Enum State Injection)**: Updating task `status` to `"archived"` or `priority` to `"urgent"` outside `['open', 'done']` and `['none', 'low', 'medium', 'high']`.
12. **Payload 12 (Cross-Tenant List Scraping)**: Executing a collection `list` query on `/tasks` or `/areas` without filtering by `ownerId == request.auth.uid`.

## 3. Red Team Audit & Conflict Report

| Collection | Identity Spoofing | State Shortcutting | Resource Poisoning | Value Poisoning | Query Trust |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `/userSettings/{userId}` | Blocked (`userId == request.auth.uid && incoming().uid == userId`) | Blocked (`themeMode in ['system', 'light', 'dark']`) | Blocked (`isValidId(userId)` + strict `.size()`) | Blocked (`isValidUserSettings(incoming())` wraps `allow update`) | `list` denied |
| `/areas/{areaId}` | Blocked (`incoming().ownerId == request.auth.uid` + immutable on update) | Blocked (`type in ['list', 'projects', 'coaching', 'fitness']`) | Blocked (`isValidId(areaId)` + `name.size() <= 80`) | Blocked (`isValidArea(incoming())` wraps `allow update`) | Enforced (`existing().ownerId == request.auth.uid`) |
| `/tasks/{taskId}` | Blocked (`incoming().ownerId == request.auth.uid` + relational owner check) | Blocked (`status in ['open', 'done']`, `priority` enum check) | Blocked (`isValidId(taskId)`, `title.size() <= 300`, `notes.size() <= 5000`) | Blocked (`isValidTask(incoming())` wraps `allow update`) | Enforced (`existing().ownerId == request.auth.uid`) |
