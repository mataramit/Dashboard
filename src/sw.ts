import { clientsClaim } from 'workbox-core';
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { ExpirationPlugin } from 'workbox-expiration';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';

interface SwPushEvent extends Event {
  data?: {
    json: () => unknown;
    text: () => string;
  } | null;
  waitUntil: (promise: Promise<unknown>) => void;
}

interface SwNotificationEvent extends Event {
  notification: Notification & { data?: Record<string, unknown> };
  waitUntil: (promise: Promise<unknown>) => void;
}

interface SwWindowClient {
  url: string;
  focused?: boolean;
  visibilityState?: DocumentVisibilityState;
  focus?: () => Promise<SwWindowClient>;
  postMessage: (message: unknown) => void;
}

interface SwScope {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>;
  skipWaiting: () => Promise<void>;
  registration: ServiceWorkerRegistration;
  clients: {
    matchAll: (opts?: {
      type?: 'window';
      includeUncontrolled?: boolean;
    }) => Promise<SwWindowClient[]>;
    openWindow?: (url: string) => Promise<SwWindowClient | null>;
  };
  location: Location;
  addEventListener: (type: string, listener: (event: Event) => void) => void;
}

interface ExtendedNotificationOptions extends NotificationOptions {
  renotify?: boolean;
  vibrate?: number[];
  timestamp?: number;
}

const sw = self as unknown as SwScope;

void sw.skipWaiting();
clientsClaim();

cleanupOutdatedCaches();
precacheAndRoute((self as unknown as SwScope).__WB_MANIFEST || []);

if (import.meta.env.PROD) {
  const navHandler = createHandlerBoundToURL('/index.html');
  const navRoute = new NavigationRoute(navHandler, {
    denylist: [/^\/api\//, /^\/uploads\//, /^\/downloads?\//i, /\.(?:apk|zip)$/i],
  });
  registerRoute(navRoute);
}

registerRoute(
  ({ url }) => url.origin === 'https://fonts.googleapis.com',
  new CacheFirst({
    cacheName: 'google-fonts-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  })
);

registerRoute(
  ({ url }) => url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'gstatic-fonts-cache',
    plugins: [
      new ExpirationPlugin({
        maxEntries: 10,
        maxAgeSeconds: 60 * 60 * 24 * 365,
      }),
      new CacheableResponsePlugin({
        statuses: [0, 200],
      }),
    ],
  })
);

function buildDeepLinkUrl(
  targetTab?: string,
  targetSubTab?: string
): string {
  if (!targetTab) return '/';
  const params = new URLSearchParams();
  params.set('tab', targetTab);
  if (targetSubTab) {
    params.set('sub', targetSubTab);
  }
  return `/?${params.toString()}`;
}

sw.addEventListener('push', (rawEvent: Event) => {
  const event = rawEvent as SwPushEvent;

  const task = (async () => {
    let payload: Record<string, unknown> = {};
    if (event.data) {
      try {
        const parsed = event.data.json();
        if (parsed && typeof parsed === 'object') {
          payload = parsed as Record<string, unknown>;
        }
      } catch {
        try {
          const text = event.data.text();
          if (text) {
            payload = { body: text };
          }
        } catch {
          // Ignore malformed push payload
        }
      }
    }

    const title =
      typeof payload.title === 'string' && payload.title.trim()
        ? payload.title.trim()
        : 'Aston Inn Mataram - Dashboard';
    const body =
      typeof payload.body === 'string' && payload.body.trim()
        ? payload.body.trim()
        : 'Ada pembaruan baru di dashboard hotel.';
    const severity =
      typeof payload.severity === 'string' ? payload.severity : 'info';
    const isUrgent = severity === 'urgent';
    const targetTab =
      typeof payload.targetTab === 'string' ? payload.targetTab : undefined;
    const targetSubTab =
      typeof payload.targetSubTab === 'string'
        ? payload.targetSubTab
        : undefined;
    const tag =
      typeof payload.tag === 'string' && payload.tag.trim()
        ? payload.tag.trim()
        : `aston-${Date.now()}`;
    const parsedTs =
      typeof payload.timestamp === 'string'
        ? Date.parse(payload.timestamp)
        : Number.NaN;

    const options: ExtendedNotificationOptions = {
      body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag,
      renotify: true,
      silent: false,
      vibrate: isUrgent ? [240, 120, 240, 120, 320] : [180, 90, 180],
      requireInteraction: Boolean(payload.requireInteraction || isUrgent),
      timestamp: Number.isFinite(parsedTs) ? parsedTs : Date.now(),
      data: {
        url: buildDeepLinkUrl(targetTab, targetSubTab),
        targetTab,
        targetSubTab,
        notificationId:
          typeof payload.id === 'string' ? payload.id : undefined,
      },
    };

    await sw.registration.showNotification(title, options);

    try {
      const windowClients = await sw.clients.matchAll({
        type: 'window',
        includeUncontrolled: true,
      });
      for (const client of windowClients) {
        client.postMessage({
          type: 'ASTON_PUSH_RECEIVED',
          payload,
        });
      }
    } catch {
      // Ignore client broadcast errors
    }
  })();

  event.waitUntil(task);
});

sw.addEventListener('notificationclick', (rawEvent: Event) => {
  const event = rawEvent as SwNotificationEvent;
  event.notification.close();

  const rawData = (event.notification.data || {}) as Record<string, unknown>;
  const targetTab =
    typeof rawData.targetTab === 'string' ? rawData.targetTab : undefined;
  const targetSubTab =
    typeof rawData.targetSubTab === 'string' ? rawData.targetSubTab : undefined;
  const targetUrl =
    typeof rawData.url === 'string' && rawData.url.startsWith('/')
      ? rawData.url
      : buildDeepLinkUrl(targetTab, targetSubTab);

  const navTask = (async () => {
    const windowClients = await sw.clients.matchAll({
      type: 'window',
      includeUncontrolled: true,
    });

    const ownOrigin = sw.location.origin;
    let chosenClient: SwWindowClient | null = null;
    for (const client of windowClients) {
      if (client.url.startsWith(ownOrigin)) {
        chosenClient = client;
        if (client.focused || client.visibilityState === 'visible') {
          break;
        }
      }
    }

    if (chosenClient) {
      if (typeof chosenClient.focus === 'function') {
        await chosenClient.focus().catch(() => undefined);
      }
      if (targetTab) {
        chosenClient.postMessage({
          type: 'ASTON_OPEN_NOTIFICATION',
          targetTab,
          targetSubTab,
          notificationId:
            typeof rawData.notificationId === 'string'
              ? rawData.notificationId
              : undefined,
        });
      }
      return;
    }

    if (typeof sw.clients.openWindow === 'function') {
      await sw.clients.openWindow(targetUrl);
    }
  })();

  event.waitUntil(navTask);
});
