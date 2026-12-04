export type BrowserPushPermissionStatus = 'granted' | 'denied' | 'default' | 'unsupported';

// Clean inline SVG badge for My Plan Store OS desktop/browser push notifications
const MPS_NOTIFICATION_ICON_SVG = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#1d4ed8"/>
        <stop offset="100%" stop-color="#4f46e5"/>
      </linearGradient>
    </defs>
    <rect width="64" height="64" rx="14" fill="url(#g)"/>
    <circle cx="32" cy="32" r="18" fill="none" stroke="#ffffff" stroke-width="3.5" stroke-opacity="0.9"/>
    <polygon points="32,17 37,32 32,47 27,32" fill="#38bdf8"/>
    <circle cx="32" cy="32" r="3.5" fill="#ffffff"/>
  </svg>`
)}`;

export function isBrowserPushSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getBrowserPushPermission(): BrowserPushPermissionStatus {
  if (!isBrowserPushSupported()) return 'unsupported';
  try {
    return window.Notification.permission as BrowserPushPermissionStatus;
  } catch {
    return 'unsupported';
  }
}

export function isEmbeddedInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export async function requestBrowserPushPermission(): Promise<{
  status: BrowserPushPermissionStatus;
  blockedByIframe?: boolean;
}> {
  if (!isBrowserPushSupported()) {
    return { status: 'unsupported' };
  }

  try {
    const current = window.Notification.permission as BrowserPushPermissionStatus;
    if (current === 'granted') {
      return { status: 'granted' };
    }
    if (current === 'denied') {
      return { status: 'denied', blockedByIframe: isEmbeddedInIframe() };
    }

    const result = await window.Notification.requestPermission();
    const status = result as BrowserPushPermissionStatus;
    return {
      status,
      blockedByIframe: status !== 'granted' && isEmbeddedInIframe()
    };
  } catch {
    return {
      status: getBrowserPushPermission(),
      blockedByIframe: isEmbeddedInIframe()
    };
  }
}

export interface BrowserPushPayload {
  title: string;
  body: string;
  tag?: string;
  silent?: boolean;
  onClick?: () => void;
}

/**
 * Displays a native OS/browser desktop push notification when permission is granted.
 * Returns true if the native notification was created successfully.
 */
export function showBrowserPushNotification(payload: BrowserPushPayload): boolean {
  if (!isBrowserPushSupported()) return false;
  if (getBrowserPushPermission() !== 'granted') return false;

  try {
    const notification = new window.Notification(payload.title, {
      body: payload.body,
      icon: MPS_NOTIFICATION_ICON_SVG,
      badge: MPS_NOTIFICATION_ICON_SVG,
      tag: payload.tag,
      // Keep native OS chime silent when we play our own chosen Web Audio tone so users don't hear double chimes
      silent: payload.silent ?? true,
      requireInteraction: false,
    });

    notification.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore focus errors
      }
      notification.close();
      payload.onClick?.();
    };

    // Auto-close after 8 seconds so OS notification center stays tidy
    window.setTimeout(() => {
      try {
        notification.close();
      } catch {
        // ignore
      }
    }, 8000);

    return true;
  } catch (err) {
    console.warn('[PushNotification] Native Notification dispatch notice:', err);
    return false;
  }
}
