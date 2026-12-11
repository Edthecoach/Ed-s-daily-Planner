# Deploying Cadence Push Notifications & Scheduled Cloud Function

Your Cadence web app already saves reminders, device push tokens, quiet hours, and daily digest preferences in Firestore, and shows in-app reminder banners while the app is open.

To receive **background push notifications when Cadence is closed** (plus Morning Digests and Overdue Nudges), complete these one-time steps on your computer.

---

## Step 1: Turn on the Firebase Blaze plan

Scheduled Cloud Functions require Firebase's pay-as-you-go **Blaze** plan (it includes a generous free tier—single-user reminder traffic stays well inside the free quota).

1. Open the [Firebase Console](https://console.firebase.google.com/) and select project **`gen-lang-client-0122832047`**.
2. In the bottom-left corner, click **Upgrade** and switch the project to **Blaze**.

---

## Step 2: Web Push VAPID key (Already Configured)

Your Firebase Cloud Messaging Web Push public VAPID key is already wired into Cadence (and can still be overridden anytime with `VITE_FIREBASE_VAPID_KEY` in `.env`).

1. Open Cadence → **Settings → Reminders & Push Notifications**.
2. Tap **Enable notifications on this device** so your device's FCM token is saved under **Registered Devices**.

---

## Step 3: Install Node.js & the Firebase CLI

On your computer, make sure you have **Node.js 20+** installed, then install the Firebase CLI:

```bash
npm install -g firebase-tools
```

---

## Step 4: Sign in and select your Firebase project

From the root folder of your downloaded/cloned Cadence project:

```bash
firebase login
firebase use gen-lang-client-0122832047
```

---

## Step 5: Install Cloud Function dependencies

```bash
cd functions
npm install
cd ..
```

---

## Step 6: Deploy the scheduled Cloud Function & Firestore indexes

```bash
firebase deploy --only functions,firestore:indexes
```

What this deploys:
- **`dispatchCadenceNotifications`**: runs every minute, finds pending reminders due now, respects your Quiet Hours (with high-priority bypass), delivers Web Push notifications with **Complete** and **Snooze 1 hour** actions, prevents duplicates via Firestore transactions, cleans up expired device tokens, and sends your optional Morning Briefing and Overdue Nudge.
- **Firestore composite indexes**: required for the scheduled reminder query (`status + remindAt`) and digest query (`ownerId + status`).

*(Optional)* If you host Cadence on a custom domain, set `CADENCE_APP_URL` as an environment variable for the function so notification taps open your exact domain.

---

## Step 7: Test on your phone or computer

1. On **iPhone/iPad**: open Cadence in Safari → **Share** → **Add to Home Screen**, open the installed app, and tap **Settings → Enable notifications on this device**.
2. Tap **Send test notification** in Settings to verify local delivery immediately.
3. Create a task due 2 minutes from now with a reminder set to **At time of task**, close the app, and confirm the background push arrives.
