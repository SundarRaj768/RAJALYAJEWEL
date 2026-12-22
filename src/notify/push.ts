/**
 * Push notifications with Firebase Cloud Messaging (free), opt-in only. Configured by public build settings
 * (VITE_FIREBASE_*); hidden when they are missing or the browser cannot do push. Firebase loads only when the
 * person turns updates on.
 */
import { getBackend } from '../api';

const cfg = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  messagingSenderId: import.meta.env.VITE_FIREBASE_SENDER_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
};
const VAPID = import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined;

export const pushConfigured = () => !!(cfg.apiKey && cfg.projectId && cfg.messagingSenderId && cfg.appId && VAPID);
export const pushSupported = () =>
  pushConfigured() && typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function deviceToken(ask: boolean): Promise<string | null> {
  if (!pushSupported()) return null;
  if (Notification.permission === 'denied') throw new Error('Notifications are blocked for this site in your browser settings.');
  if (Notification.permission !== 'granted') {
    if (!ask) return null;
    if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifications were not allowed.');
  }
  // the site's one worker (also used for the installed app); registering again returns the same one
  const reg = await navigator.serviceWorker.register('/push-sw.js', { scope: '/' });
  const [{ initializeApp, getApps }, { getMessaging, getToken, onMessage }] = await Promise.all([import('firebase/app'), import('firebase/messaging')]);
  const app = getApps()[0] ?? initializeApp({ ...cfg, authDomain: `${cfg.projectId}.firebaseapp.com` });
  const messaging = getMessaging(app);
  // while the page is open, show the update the same way
  onMessage(messaging, (p) => {
    const d = (p.data ?? {}) as Record<string, string>;
    void reg.showNotification(d.title ?? 'Order update', { body: d.body ?? '', icon: '/icons/rk-apple-touch.png', data: { link: d.link ?? '/' } });
  });
  return getToken(messaging, { vapidKey: VAPID, serviceWorkerRegistration: reg });
}

/** Is this device getting updates for this order (or, without an order, new-order alerts for staff)? */
export async function pushIsOn(orderToken?: string): Promise<boolean> {
  try {
    const t = await deviceToken(false);
    return t ? (await getBackend()).pushState(t, orderToken ?? null) : false;
  } catch { return false; }
}
export async function pushTurnOn(orderToken?: string) {
  const t = await deviceToken(true);
  if (!t) throw new Error('This browser cannot receive notifications.');
  const b = await getBackend();
  if (orderToken) await b.pushSubscribeOrder(t, orderToken);
  else await b.pushSubscribeStaff(t);
}
export async function pushTurnOff(orderToken?: string) {
  const t = await deviceToken(false);
  if (t) await (await getBackend()).pushUnsubscribe(t, orderToken ?? null);
}
