import {
  getMessaging,
  getToken,
  isSupported as isMessagingSupported,
  onMessage,
  MessagePayload,
} from 'firebase/messaging';
import { app } from '../firebase';
import {
  DeviceNotificationStatusInfo,
  DeviceTokenEntry,
} from '../types/reminders';
import { getBrowserTimezone } from '../utils/reminderUtils';

const LOCAL_DEVICE_ID_KEY = 'cadence_push_device_id';
const LOCAL_DEVICE_TOKEN_KEY = 'cadence_push_fcm_token';

function isIOSDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function isStandalonePWA(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

export function getOrCreateLocalDeviceId(): string {
  try {
    const existing = localStorage.getItem(LOCAL_DEVICE_ID_KEY);
    if (existing) return existing;
    const created = `dev_${Date.now().toString(36)}_${Math.random()
      .toString(36)
      .slice(2, 8)}`;
    localStorage.setItem(LOCAL_DEVICE_ID_KEY, created);
    return created;
  } catch {
    return `dev_${Date.now().toString(36)}`;
  }
}

export function getStoredLocalFcmToken(): string | null {
  try {
    return localStorage.getItem(LOCAL_DEVICE_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function getDefaultDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'This device';
  const ua = navigator.userAgent;

  let device = 'Desktop';
  if (/iPhone/i.test(ua)) device = 'iPhone';
  else if (/iPad/i.test(ua)) device = 'iPad';
  else if (/Android/i.test(ua)) device = 'Android';
  else if (/Macintosh|Mac OS/i.test(ua)) device = 'Mac';
  else if (/Windows/i.test(ua)) device = 'Windows';
  else if (/Linux/i.test(ua)) device = 'Linux';

  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua)) browser = 'Safari';

  return `${device} (${browser})`;
}

export function getDevicePlatform(): string {
  if (typeof navigator === 'undefined') return 'web';
  const ua = navigator.userAgent;
  if (/iphone|ipad|ipod/i.test(ua)) return 'ios-pwa';
  if (/android/i.test(ua)) return 'android-web';
  if (/macintosh|mac os/i.test(ua)) return 'macos-web';
  if (/windows/i.test(ua)) return 'windows-web';
  return 'web';
}

// Public Firebase Cloud Messaging Web Push VAPID key (scoped public browser key; safe for client bundle)
const DEFAULT_PUBLIC_VAPID_KEY =
  'BDsVQstxrVzktJl73xWlZ4-thTFy4pVgoeZxXIpbvA2pl5SP2siWRu0qTY5ddf_kfJMeWEv8zCrUEoT_1NoPVTg';

export function getVapidKey(): string {
  const envKey = (import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined) || '';
  return envKey.trim() || DEFAULT_PUBLIC_VAPID_KEY;
}

export function isInEmbeddedFrame(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function getDeviceNotificationStatus(
  deviceTokens: DeviceTokenEntry[]
): DeviceNotificationStatusInfo {
  const hasVapidKey = getVapidKey().length > 0;
  const ios = isIOSDevice();
  const standalone = isStandalonePWA();
  const embedded = isInEmbeddedFrame();
  const localDeviceId = getOrCreateLocalDeviceId();
  const localToken = getStoredLocalFcmToken();

  const currentDeviceRegistered = deviceTokens.some(
    (entry) =>
      entry.id === localDeviceId ||
      (localToken !== null && entry.token === localToken)
  );

  if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
    const needsIOSHomeScreen = ios && !standalone;
    return {
      status: 'not_supported',
      label: 'Not supported',
      description: needsIOSHomeScreen
        ? 'iPhone and iPad require installing Cadence to your Home Screen before push notifications become available.'
        : 'This browser does not support Web Push notifications.',
      guidance: needsIOSHomeScreen
        ? 'Open Cadence in Safari, tap Share, then choose Add to Home Screen. Launch Cadence from your Home Screen and return here to enable notifications.'
        : 'Use a modern browser (Chrome, Safari 16.4+, Edge, or Firefox) over HTTPS to receive push notifications.',
      needsIOSHomeScreen,
      isEmbeddedFrame: embedded,
      hasVapidKey,
      currentDeviceRegistered: false,
    };
  }

  const permission = Notification.permission;

  // Cross-origin iframes (such as embedded preview panes) always report 'denied'
  // or block Notification.requestPermission() regardless of the parent tab's settings.
  if (embedded && permission !== 'granted') {
    return {
      status: 'embedded_preview',
      label: 'Open in new tab to enable',
      description:
        'Browsers automatically block push notifications inside embedded preview frames—even if you allow notifications in the address bar.',
      guidance:
        'Open Cadence in its own full browser tab (or install it to your Home Screen), then tap "Enable notifications on this device". In-app reminder banners still work here.',
      needsIOSHomeScreen: false,
      isEmbeddedFrame: true,
      hasVapidKey,
      currentDeviceRegistered,
    };
  }

  if (permission === 'denied') {
    return {
      status: 'blocked',
      label: 'Blocked',
      description: 'Notifications are currently blocked for this site in your browser or OS settings.',
      guidance: ios
        ? 'Open iPhone Settings → Notifications → Cadence and turn Allow Notifications on, then reload the app.'
        : 'Click the site-settings icon to the left of the URL in your browser address bar, set Notifications to Allow (and ensure browser notifications are allowed in macOS/Windows system settings), then reload or click Recheck status.',
      needsIOSHomeScreen: false,
      isEmbeddedFrame: false,
      hasVapidKey,
      currentDeviceRegistered,
    };
  }

  if (permission === 'granted') {
    return {
      status: 'active',
      label: 'Active',
      description: currentDeviceRegistered
        ? 'Notifications are enabled and this device is registered to receive push reminders.'
        : 'Browser notification permission is granted. Tap Enable on this device to link your push token.',
      guidance: hasVapidKey
        ? 'Reminders will appear as push notifications when Cadence is closed and as banners while open.'
        : 'Local notifications work now. To receive background push notifications when closed, set VITE_FIREBASE_VAPID_KEY and deploy the Cloud Function (see CLOUD_FUNCTIONS_SETUP.md).',
      needsIOSHomeScreen: false,
      isEmbeddedFrame: embedded,
      hasVapidKey,
      currentDeviceRegistered,
    };
  }

  return {
    status: 'not_enabled',
    label: 'Not enabled',
    description: 'Notifications have not been enabled on this device yet.',
    guidance:
      'Tap "Enable notifications on this device" below to grant permission and register this device for reminders.',
    needsIOSHomeScreen: ios && !standalone,
    isEmbeddedFrame: embedded,
    hasVapidKey,
    currentDeviceRegistered: false,
  };
}

export async function registerMessagingServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }
  try {
    const registration = await navigator.serviceWorker.register(
      '/firebase-messaging-sw.js',
      { scope: '/firebase-cloud-messaging-push-scope' }
    );
    await navigator.serviceWorker.ready;
    return registration;
  } catch (err) {
    console.warn('Could not register firebase-messaging-sw.js:', err);
    return null;
  }
}

export async function enableNotificationsOnThisDevice(
  existingTokens: DeviceTokenEntry[],
  customLabel?: string
): Promise<{
  granted: boolean;
  updatedTokens: DeviceTokenEntry[] | null;
  timezone: string;
  message: string;
}> {
  const timezone = getBrowserTimezone();

  if (typeof window === 'undefined' || !('Notification' in window)) {
    return {
      granted: false,
      updatedTokens: null,
      timezone,
      message: 'Notifications are not supported in this browser.',
    };
  }

  // Must be triggered directly by user tap (iOS Safari requirement)
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return {
      granted: false,
      updatedTokens: null,
      timezone,
      message:
        permission === 'denied'
          ? 'Notifications were blocked. You can re-enable them in browser or device settings.'
          : 'Notification permission was dismissed.',
    };
  }

  const label = (customLabel || getDefaultDeviceLabel()).trim().slice(0, 64);
  const deviceId = getOrCreateLocalDeviceId();
  const platform = getDevicePlatform();
  const nowIso = new Date().toISOString();
  const vapidKey = getVapidKey();

  const swReg = await registerMessagingServiceWorker();

  let fcmToken: string | null = null;
  if (vapidKey) {
    try {
      const supported = await isMessagingSupported();
      if (supported && swReg) {
        const messaging = getMessaging(app);
        fcmToken = await getToken(messaging, {
          vapidKey,
          serviceWorkerRegistration: swReg,
        });
      }
    } catch (err) {
      console.warn('FCM getToken failed:', err);
    }
  }

  if (fcmToken) {
    try {
      localStorage.setItem(LOCAL_DEVICE_TOKEN_KEY, fcmToken);
    } catch {
      // ignore storage errors
    }

    const filtered = existingTokens.filter(
      (entry) => entry.id !== deviceId && entry.token !== fcmToken
    );
    const nextEntry: DeviceTokenEntry = {
      id: deviceId,
      token: fcmToken,
      label,
      platform,
      lastSeenAt: nowIso,
    };
    const updatedTokens = [nextEntry, ...filtered].slice(0, 20);

    return {
      granted: true,
      updatedTokens,
      timezone,
      message: `Push notifications enabled for ${label}.`,
    };
  }

  // Permission is granted, even if VAPID key is not yet configured for background FCM
  const fallbackMessage = vapidKey
    ? 'Notification permission granted, but this browser did not return a push token. In-app and local notifications are active.'
    : 'Notification permission granted! Local notifications work now. Add VITE_FIREBASE_VAPID_KEY to finish enabling background push delivery.';

  return {
    granted: true,
    updatedTokens: null,
    timezone,
    message: fallbackMessage,
  };
}

export async function sendTestNotification(): Promise<{
  sent: boolean;
  message: string;
}> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return {
      sent: false,
      message: 'This browser does not support system notifications.',
    };
  }

  if (Notification.permission !== 'granted') {
    return {
      sent: false,
      message: 'Enable notifications on this device first before sending a test.',
    };
  }

  const title = 'Cadence test reminder';
  const body = 'Notifications are working on this device.';

  try {
    if ('serviceWorker' in navigator) {
      const reg =
        (await navigator.serviceWorker.getRegistration('/firebase-cloud-messaging-push-scope')) ||
        (await navigator.serviceWorker.ready);
      if (reg && typeof reg.showNotification === 'function') {
        const options: NotificationOptions & {
          actions?: Array<{ action: string; title: string }>;
        } = {
          body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag: 'cadence-test-notification',
          data: {
            url: '/',
            sourceType: 'test',
          },
          actions: [
            { action: 'complete', title: 'Complete' },
            { action: 'snooze_1h', title: 'Snooze 1 hour' },
          ],
        };
        await reg.showNotification(title, options);
        return {
          sent: true,
          message: 'Test notification sent.',
        };
      }
    }

    new Notification(title, {
      body,
      icon: '/pwa-192x192.png',
      tag: 'cadence-test-notification',
    });
    return {
      sent: true,
      message: 'Test notification sent.',
    };
  } catch (err) {
    return {
      sent: false,
      message:
        err instanceof Error
          ? err.message
          : 'Could not display test notification on this device.',
    };
  }
}

export async function subscribeToForegroundFcmMessages(
  onPayload: (payload: MessagePayload) => void
): Promise<() => void> {
  try {
    const supported = await isMessagingSupported();
    if (!supported) return () => {};
    const messaging = getMessaging(app);
    return onMessage(messaging, onPayload);
  } catch {
    return () => {};
  }
}
