# Cadence Personal Planner

**Version:** 1.0.0  
Cadence is a calm, private, mobile-friendly personal planner built with React, TypeScript, Tailwind CSS, Firebase Authentication, Cloud Firestore, and Firebase Cloud Messaging (FCM).

---

## What's Included

- **Core Daily Planning:** Today & Inbox view, Upcoming timeline, Someday list, subtasks, flexible recurrence, drag reordering, top-3 Today stars, and Quick Capture (`N`).
- **Guided Weekly Review:** Step-by-step Monday–Sunday review saved in Firestore with Look Back, Clear the Misses, Inbox Zero, Area Check, and Next Week planning.
- **Google Calendar Sync (Read-Only):** Shows events from selected calendars inside Today, Upcoming, and Life Areas, with area mapping and keyword rules.
- **Reminders & Quiet Hours:** In-app due banners while open, plus scheduled push notifications (task reminders, Morning Digest, Overdue Nudge, Calendar lead alerts, Weekly Review, Writing/Fitness/Church reminders, and optional Monthly Backup reminder).
- **Life-Area Modules:**
  - **Coaching:** Clients, Sessions, Action Items, Follow-up Tasks, Calendar event linking, optional PIN lock, and client-name redaction in notifications.
  - **Writing & Learning Projects:** Projects, Milestones, Chapters/Sections, Word-count & Study logs, Writing Ideas, Templates, and Stalled project badges.
  - **Fitness:** Quick-log & full workouts, strength sets with last-time hints, Workout Templates, Weekly Plan synced to tasks, and Body Measurements.
  - **Home:** Recurring Maintenance items with cost history & vehicle mileage tracking, Vehicles, Home Lists, and Home Projects.
  - **Family:** People & Reach-out cadence, Birthdays & Anniversaries timeline, Gift/Card planning tasks, and Family Plans.
  - **Church:** Sermon/Lesson Prep pipeline with checklists & timers, Private Prayer journal (optional PIN lock), Serving schedule, Meetings, and Devotions reading plans.
- **Safety, Search & Polish:**
  - **Global Search** (`Cmd/Ctrl + K` or `/`): Fast, typo-tolerant client-side search across all modules with type/area/date filters, recent searches, privacy exclusions, and PIN lock enforcement.
  - **Backup & Restore:** Full JSON export (excluding tokens & PIN hashes), Merge or Replace All restore with schema validation, CSV exports (Tasks, Workouts, Word-count logs), and optional Monthly Backup reminder.
  - **30-Day Trash:** Deleted tasks, projects, and writing notes are held for 30 days in Settings → Trash with one-tap Restore and Undo toasts.
  - **Offline Support & Reliability:** Firestore offline cache with live reconnect banner, lazy-loaded views, per-module error isolation, and desktop keyboard shortcuts (`?`).

---

## Firestore Collections

Every document is scoped strictly to its signed-in owner (`ownerId == request.auth.uid`, or document ID `== request.auth.uid` for per-user settings):

| Category | Collections |
| --- | --- |
| **Core & Settings** | `userSettings`, `areas`, `tasks`, `reminders`, `weeklyReviews`, `trash` |
| **Google Calendar** | `calendarSettings`, `calendarEvents` |
| **Coaching** | `clients`, `sessions` |
| **Writing & Learning** | `projects`, `wordLogs`, `studyLogs`, `writingIdeas` |
| **Fitness** | `workouts`, `workoutTemplates`, `measurements`, `fitnessPlans` |
| **Home & Family** | `maintenanceItems`, `vehicles`, `homeLists`, `people`, `familyDates`, `familyPlans` |
| **Church** | `preparations`, `churchSeries`, `prayerRequests`, `serviceRoles`, `churchRecurringEvents`, `churchMeetings`, `devotionLogs`, `devotionPlans` |

---

## Deploying Firebase Rules, Indexes & Cloud Functions

Cadence uses three Firebase backend artifacts in this repository:

1. **Firestore Security Rules (`firestore.rules`)**
   ```bash
   firebase deploy --only firestore:rules
   ```
2. **Firestore Composite Indexes (`firestore.indexes.json`)**
   Required for fast queries on reminders, completed tasks, word logs, workouts, devotion logs, and 30-day trash expiration:
   ```bash
   firebase deploy --only firestore:indexes
   ```
3. **Push Notification Cloud Function (`functions/src/index.ts`)**
   The scheduled function `dispatchCadenceNotifications` runs every minute (`onSchedule('every 1 minutes')`) via Cloud Scheduler. It:
   - Dispatches due task, calendar, coaching session, family date, and church serving reminders to registered FCM device tokens (respecting Quiet Hours and high-priority override).
   - Sends timezone-aware Morning Digests (redacting coaching client task titles when enabled), Overdue Nudges, Weekly Review reminders, Writing/Fitness/Prayer/Devotion reminders, and optional Monthly Backup reminders.
   - Sends push messages using Firebase Admin Messaging (`admin.messaging().sendEachForMulticast`) and automatically prunes invalid/expired device tokens.

   To build and deploy the Cloud Function:
   ```bash
   cd functions && npm install && npm run build && cd ..
   firebase deploy --only functions
   ```

---

## Exporting & Restoring Backups

1. Open **Settings → Backup, Restore & CSV Exports**.
2. Click **Export all data (JSON)** to download a dated file (e.g., `cadence-backup-2026-12-11.json`). Device push tokens, PIN hashes, and Google Calendar tokens are never included in the export.
3. You can also export standalone CSV spreadsheets for **Tasks**, **Workouts**, and **Word-count logs**.
4. To restore a JSON backup:
   - Choose a previously exported `.json` file. Cadence validates the schema and displays item counts before changing anything.
   - **Merge (recommended):** Adds missing items and updates existing items only when the backup's `updatedAt` timestamp is newer than your current copy.
   - **Replace all:** Deletes existing data in backed-up collections and writes the backup cleanly (requires typing `REPLACE ALL` to confirm).
5. To recover a recently deleted task, project, or writing note without restoring a full backup, open **Settings → Recently Deleted (Trash)** within 30 days and click **Restore**.
