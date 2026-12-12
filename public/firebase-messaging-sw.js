/* eslint-disable no-undef */
// Cadence Personal Planner — Background Web Push & Notification Actions Service Worker

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = {
      notification: {
        title: 'Cadence Reminder',
        body: event.data ? event.data.text() : 'You have a reminder due.',
      },
    };
  }

  const notif = payload.notification || {};
  const data = payload.data || {};
  const title = notif.title || data.title || 'Cadence Reminder';
  const body = notif.body || data.body || 'Tap to view in Cadence.';
  const taskId = data.taskId || '';
  const reminderId = data.reminderId || '';
  const calendarEventId = data.calendarEventId || '';
  const sourceType = data.sourceType || (data.type === 'task_reminder' ? 'task' : 'task');
  const openView = data.openView || (sourceType === 'weekly_review' ? 'review' : '');
  const priority = data.priority || 'none';

  const options = {
    body,
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: data.tag || (reminderId ? `cadence-rem-${reminderId}` : `cadence-${Date.now()}`),
    renotify: true,
    data: {
      taskId,
      reminderId,
      calendarEventId,
      sourceType,
      openView,
      priority,
      title,
      body,
      url: openView
        ? `/?openView=${encodeURIComponent(openView)}`
        : taskId
        ? `/?taskId=${encodeURIComponent(taskId)}`
        : '/',
    },
    actions:
      sourceType === 'task' && taskId
        ? [
            { action: 'complete', title: 'Complete' },
            { action: 'snooze_1h', title: 'Snooze 1 hour' },
          ]
        : [],
  };

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsList) => {
      // If any Cadence window is visible & focused, hand off to the in-app reminder banner instead of showing a system notification
      const activeVisibleClient = clientsList.find(
        (c) => c.visibilityState === 'visible' || c.focused
      );
      if (activeVisibleClient) {
        activeVisibleClient.postMessage({
          type: 'CADENCE_FOREGROUND_PUSH',
          payload: {
            title,
            body,
            data: {
              taskId: taskId || null,
              reminderId: reminderId || null,
              calendarEventId: calendarEventId || null,
              sourceType,
              openView: openView || null,
              priority,
            },
          },
        });
        return;
      }
      return self.registration.showNotification(title, options);
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const action = event.action || 'open';
  const taskId = data.taskId || '';
  const reminderId = data.reminderId || '';
  const openView = data.openView || '';

  const params = new URLSearchParams();
  if (taskId) params.set('taskId', taskId);
  if (reminderId) params.set('reminderId', reminderId);
  if (openView) params.set('openView', openView);
  if (action === 'complete' || action === 'snooze_1h') {
    params.set('notifAction', action);
  }
  const targetUrl = params.toString() ? `/?${params.toString()}` : '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientsList) => {
      for (const client of clientsList) {
        if ('focus' in client) {
          client.postMessage({
            type: 'CADENCE_NOTIFICATION_ACTION',
            action,
            taskId: taskId || null,
            reminderId: reminderId || null,
            openView: openView || null,
          });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
