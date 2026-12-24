// Phone alerts, this device's side. It asks for permission, gets an address from the
// phone's own push service (Apple's or Google's), and gives it to the app's small server
// with the next week of alerts (core/alerts.js). See netlify/ for the other side.
import { data, save, onStore } from './store.js';
import { todayISO } from '../lib/dates.js';
import { buildOutbox } from '../core/alerts.js';
import { onSync, isUpToDate } from './sync.js';

const API = 'api/alerts';
const SENT_KEY = 'fc_alerts_sent';   // the last list the server accepted, to skip repeats
const DEVICE_KEY = 'fc_alerts_on';   // this device wants alerts, and under which id
const WAIT_MS = 3000;

let subscription = null, timer = null;

export const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const blocked = () => supported() && Notification.permission === 'denied';
export const isOnHere = () => !!subscription && !!localStorage.getItem(DEVICE_KEY);

async function call(method, body, keepalive = false) {
  let res;
  try {
    res = await fetch(API, { method, keepalive, ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  } catch { throw new Error("Couldn't reach the alerts server. Check your signal."); }
  const type = res.headers.get('content-type') || '';
  if (res.status === 404 || !type.includes('json')) throw new Error('Alerts only work on the published app, not a local copy.');
  const reply = await res.json();
  if (!res.ok) throw new Error(reply.error || `The alerts server returned an error (${res.status}).`);
  return reply;
}

const toBytes = key => Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2, '0')).join('');

async function subscribe() {
  const { key } = await call('GET');
  const registration = await navigator.serviceWorker.ready;
  const existing = await registration.pushManager.getSubscription();
  const sameKey = existing && toBytes(key).every((b, i) => new Uint8Array(existing.options.applicationServerKey || [])[i] === b);
  if (existing && !sameKey) await existing.unsubscribe();
  subscription = sameKey ? existing : await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(key) });
}

// Has to be called from a tap, or phones refuse to ask
export async function turnOn() {
  if (await Notification.requestPermission() !== 'granted') throw new Error('Notifications are blocked for this app. You can allow them in your phone settings.');
  await subscribe();
  if (!data.alertsId) { data.alertsId = newId(); save(); }
  localStorage.setItem(DEVICE_KEY, data.alertsId);
  localStorage.removeItem(SENT_KEY);
  await upload();
}

export async function turnOff() {
  const id = localStorage.getItem(DEVICE_KEY), endpoint = subscription?.endpoint;
  localStorage.removeItem(DEVICE_KEY);
  await subscription?.unsubscribe();
  subscription = null;
  if (id && endpoint) await call('DELETE', { id, endpoint });
}

export const sendTest = () => call('POST', { ...message(), test: true });

const message = () => ({
  id: data.alertsId, items: buildOutbox(data, new Date(), todayISO()),
  ...(isOnHere() ? { device: { endpoint: subscription.endpoint, keys: subscription.toJSON().keys } } : {}),
});

// Every device that shares the logs keeps the list fresh, so a meal logged on the laptop
// also cancels the phone's nudge. It waits for the first sync, or it could send old news.
async function upload(leaving = false) {
  clearTimeout(timer);
  timer = null;
  if (!data.alertsId || !isUpToDate()) return;
  const body = message(), text = JSON.stringify(body);
  if (text === localStorage.getItem(SENT_KEY)) return;
  await call('POST', body, leaving);
  localStorage.setItem(SENT_KEY, text);
  await leaveOldChannel();
}

// Two devices set up before their first sync start with an id each. The sync settles on
// one, and whoever lost moves over.
async function leaveOldChannel() {
  const mine = localStorage.getItem(DEVICE_KEY);
  if (!isOnHere() || mine === data.alertsId) return;
  localStorage.setItem(DEVICE_KEY, data.alertsId);
  await call('DELETE', { id: mine });
}

const quietly = promise => promise.catch(e => console.warn('Alerts not updated', e));

export function queueAlerts() {
  if (!data.alertsId) return;
  clearTimeout(timer);
  timer = setTimeout(() => quietly(upload()), WAIT_MS);
}

export async function startAlerts() {
  onStore('save', queueAlerts);
  onSync('done', queueAlerts);
  // You often log something and lock the phone straight away, which freezes timers
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && timer) quietly(upload(true)); });
  if (supported() && localStorage.getItem(DEVICE_KEY) && Notification.permission === 'granted') {
    const registration = await navigator.serviceWorker.ready;
    subscription = await registration.pushManager.getSubscription();
    if (!subscription) await quietly(subscribe()); // phones drop an address now and then
  }
  queueAlerts();
}
