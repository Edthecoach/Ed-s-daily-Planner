# Cadence Security & Privacy Review

**App Version:** 1.0.0  
**Scope:** Full audit of Firestore security rules, client-side codebase, Google Calendar OAuth token handling, push notification payloads, backup exports, and npm dependencies.

---

## 1. Firestore Security Rules Audit (`firestore.rules`)

All **31 Firestore collections** were reviewed and validated with `npx eslint firestore.rules` (0 errors, 0 warnings):

- **Default Deny-All Catch-All:** `match /{document=**} { allow read, write: if false; }` ensures no unmapped path is readable or writable.
- **Strict Owner-Only Isolation:** Every collection enforces `isAuthenticated()` plus `resource.data.ownerId == request.auth.uid` (or `userId == request.auth.uid` for `/userSettings/{userId}` and `/calendarSettings/{userId}`). Cross-user reads, queries, updates, and deletes are rejected by Firestore rules.
- **Immutable Ownership & Field Validation:** Every `create` and `update` rule verifies `ownerId` cannot be reassigned, validates expected field types, checks ID/date/time regex patterns, and caps string/array lengths (e.g., `trash.payloadJson <= 45,000` chars, task titles `<= 300`, notes `<= 5,000`).
- **30-Day Trash Collection (`/trash/{trashId}`):** Added in this pass with strict owner-only read/create/delete rules (no cross-user access, no client update mutation needed, validated `itemType`, `title`, `payloadJson`, `deletedAt`, and `expiresAt`).
- **Complete List of Audited Collections:**
  `userSettings`, `areas`, `tasks`, `reminders`, `calendarSettings`, `calendarEvents`, `weeklyReviews`, `projects`, `wordLogs`, `studyLogs`, `writingIdeas`, `clients`, `sessions`, `workouts`, `workoutTemplates`, `measurements`, `fitnessPlans`, `maintenanceItems`, `vehicles`, `homeLists`, `people`, `familyDates`, `familyPlans`, `preparations`, `churchSeries`, `prayerRequests`, `serviceRoles`, `churchRecurringEvents`, `churchMeetings`, `devotionLogs`, `devotionPlans`, `trash`.

---

## 2. Secrets, API Keys & Codebase Scan

- **Hardcoded Secrets Scan:** The client source tree (`src/`) was scanned for private keys, service account JSON blobs, OAuth client secrets, and bearer tokens. None exist in the codebase.
- **Firebase Client Config (`firebase-applet-config.json`):** Contains only standard public Firebase Web SDK identifiers (`apiKey`, `authDomain`, `projectId`, `messagingSenderId`, `appId`) designed to be public in browser apps; actual data access is enforced exclusively by Firebase Auth + `firestore.rules`.
- **Safe Rendering & Formula Protection:**
  - No `dangerouslySetInnerHTML`, `innerHTML`, `eval`, or `new Function` calls are used anywhere in the app.
  - CSV exports (`Tasks`, `Workouts`, `Word-count logs`) neutralize leading formula characters (`=`, `+`, `-`, `@`, `\t`) with a single-quote prefix so exported spreadsheets cannot trigger formula execution.

---

## 3. Google Calendar OAuth Token Handling

- **Read-Only Scope:** Cadence requests only `https://www.googleapis.com/auth/calendar.readonly` so it can never modify or delete events on Google Calendar.
- **In-Memory Only:** The short-lived Google OAuth access token is kept strictly in volatile JavaScript module memory (`src/services/calendarRepository.ts`). It is **never** written to `localStorage`, `sessionStorage`, `IndexedDB`, cookies, or Firestore.
- **Sign-Out & Disconnect Revocation:**
  - Signing out clears the in-memory token immediately.
  - Disconnecting Google Calendar revokes the active token with Google's endpoint (`https://oauth2.googleapis.com/revoke`), clears the in-memory token, marks `calendarSettings.connected = false`, and deletes all cached `calendarEvents` and calendar event reminders from Firestore.
- **Known Architectural Constraint:** Because Cadence runs as a client-side web app without a backend OAuth client secret / refresh-token vault, Google access tokens expire after ~1 hour or on full page reload and require a one-tap **Reconnect** button to obtain a fresh read-only token. This avoids storing any long-lived credentials in the browser or Firestore.

---

## 4. Push Notification & Search Privacy

- **Prayer Privacy:** Daily prayer reminders always send generic text (`"Time to pray"`) and never include prayer request titles, people's names, or details.
- **Coaching Client Name Redaction (Fixed in This Pass):**
  - Coaching session reminders already respected `coachingHideNamesInNotifications` (default `true`), replacing client names with `"Upcoming coaching session"`.
  - **Issue Found & Fixed:** The Cloud Function Morning Digest (`functions/src/index.ts`) previously displayed raw task titles for due tasks—meaning a coaching follow-up task containing a client's name could appear in the Morning Digest push payload. This was patched so any task linked to a coaching client (`clientId`) or coaching session (`sessionId`) is redacted to `"Coaching follow-up"` when `coachingHideNamesInNotifications` is enabled.
- **Search Privacy & PIN Locks:**
  - Settings provides dedicated toggles to exclude **Prayer** and/or **Coaching** items from Global Search completely.
  - When Coaching PIN Lock or Prayer PIN Lock is enabled and locked, Global Search never reveals matching titles or snippets; it shows only a count banner offering to unlock the area first.

---

## 5. Backup & Restore Safety

- **Sensitive Fields Excluded From Exports:** Full JSON backups explicitly strip:
  - `userSettings.deviceTokens` (FCM push device tokens)
  - `userSettings.coachingPinHash` (local area PIN hash)
  - `calendarSettings` (Google account connection metadata) and any in-memory OAuth tokens
  - Internal `ownerId` fields (re-stamped to the currently signed-in `request.auth.uid` on restore)
- **Validated Restore Modes:**
  - **Merge (Default):** Validates JSON schema and IDs before writing, creates missing items, and only updates an existing item if the backup's `updatedAt` is strictly newer than the live Firestore document.
  - **Replace All:** Requires typing `REPLACE ALL` in a confirmation dialog before deleting existing documents in backed-up collections and writing the backup.

---

## 6. Dependency Audit Notes

Running `bun audit` reported 6 transitive advisories in build/server-only sub-dependencies:
- `@grpc/grpc-js` (transitive under `firebase` Node transport—not executed in the browser bundle)
- `glob` and `minimatch` (transitive under `vite-plugin-pwa` and `eslint`—development/build-time CLI tools only, never shipped to browsers)

Because these advisories live in transitive upstream trees of `firebase`, `eslint`, and `vite-plugin-pwa` and do not run in the client runtime, no breaking major-version overrides were forced. Updating those top-level packages as upstream releases become available will clear the advisories cleanly.
