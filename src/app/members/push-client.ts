// Browser-side helpers for web push. Nothing here asks for permission by itself:
// `enablePush` must be called from a click handler.

export type PushSupport =
  | {state: 'unsupported'}
  | {state: 'ios-needs-install'}
  | {state: 'ready'};

export function detectPushSupport(): PushSupport {
  const userAgent = navigator.userAgent;
  const isIos = /iPad|iPhone|iPod/.test(userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone = window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & {standalone?: boolean}).standalone === true;
  const hasApis = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  // iOS Safari only exposes web push to a site added to the Home Screen.
  if (isIos && !isStandalone) return {state: 'ios-needs-install'};
  return hasApis ? {state: 'ready'} : {state: 'unsupported'};
}

export function urlBase64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
  return bytes;
}

async function registration() {
  // The app only registers the worker off-localhost; registering again is a no-op elsewhere.
  return (await navigator.serviceWorker.getRegistration('/')) ?? navigator.serviceWorker.register('/sw.js');
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await registration();
  await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

export type PushConfig = {enabled: boolean; publicKey: string | null};

export async function fetchPushConfig(): Promise<PushConfig> {
  const response = await fetch('/api/push/public-key', {credentials: 'same-origin'});
  if (!response.ok) return {enabled: false, publicKey: null};
  return response.json() as Promise<PushConfig>;
}

export async function saveSubscriptionOnServer(subscription: PushSubscription) {
  const response = await fetch('/api/member/push/subscription', {
    method: 'POST',
    credentials: 'same-origin',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(subscription.toJSON()),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => null) as {message?: string} | null;
    throw new Error(data?.message ?? 'Something went wrong. Try again.');
  }
}

async function deleteSubscriptionOnServer(endpoint: string) {
  await fetch(`/api/member/push/subscription?endpoint=${encodeURIComponent(endpoint)}`, {
    method: 'DELETE',
    credentials: 'same-origin',
  });
}

export type EnableResult = 'enabled' | 'denied' | 'dismissed';

/** Asks for permission (call only from a user gesture), subscribes and stores the subscription. */
export async function enablePush(publicKey: string): Promise<EnableResult> {
  const permission = await Notification.requestPermission();
  if (permission === 'denied') return 'denied';
  if (permission !== 'granted') return 'dismissed';
  const reg = await registration();
  await navigator.serviceWorker.ready;
  const subscription = (await reg.pushManager.getSubscription()) ??
    await reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: urlBase64ToBytes(publicKey)});
  await saveSubscriptionOnServer(subscription);
  return 'enabled';
}

/** Unsubscribes this browser and deletes the server row. Safe to call when nothing is subscribed. */
export async function disablePush() {
  if (!('serviceWorker' in navigator)) return;
  const reg = await navigator.serviceWorker.getRegistration('/');
  const subscription = await reg?.pushManager?.getSubscription();
  if (!subscription) return;
  await deleteSubscriptionOnServer(subscription.endpoint).catch(() => {});
  await subscription.unsubscribe().catch(() => false);
}

/** Called before sign-out so a shared phone does not keep receiving the previous member's pushes. */
export async function removePushOnSignOut() {
  try {
    await Promise.race([disablePush(), new Promise(resolve => setTimeout(resolve, 3000))]);
  } catch {
    // Sign-out must never be blocked by push cleanup.
  }
}
