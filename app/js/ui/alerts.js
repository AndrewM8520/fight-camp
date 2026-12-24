// The alerts panel under More
import { html, attr } from '../lib/dom.js';
import { onAction, onChange } from '../lib/actions.js';
import { data } from '../services/store.js';
import { ALERTS, alertSettings } from '../core/alerts.js';
import { supported, blocked, isOnHere, turnOn, turnOff, sendTest } from '../services/push.js';
import { commit, render } from './app.js';
import { icon } from './art.js';
import { toast } from './celebrate.js';

export const isInstalled = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIPhone = () => /iPhone|iPad/.test(navigator.userAgent);
let busy = false;

function status() {
  if (isOnHere()) {
    return html`<div class="buttons"><button class="button button--quiet" data-action="alerts-test">Send a test</button><button class="button button--quiet" data-action="alerts-off">Turn off here</button></div>`;
  }
  if (isIPhone() && !isInstalled()) return html`<p class="note">iPhones only allow alerts from the home-screen app. Add it from Safari with Share, Add to Home Screen, then open it from there and come back to this page.</p>`;
  if (!supported()) return html`<p class="note">This browser can't show alerts.</p>`;
  if (blocked()) return html`<p class="note">Notifications are blocked for this app. Allow them in your phone's settings under Notifications, then open the app again.</p>`;
  return html`<button class="button" data-action="alerts-on" ${attr('disabled', busy)}>${icon('bell')}${busy ? 'Turning on…' : 'Turn on for this device'}</button>`;
}

export function alertsPanel() {
  const settings = alertSettings(data);
  return html`<section class="panel"><h2>Alerts</h2>
    <p class="note">They skip anything you've already logged, and stop by themselves if you're away for a week.</p>
    ${status()}
    <ul class="rows alerts">${ALERTS.map(({ kind, label, about }) => html`<li>
      <label class="check"><input type="checkbox" data-change="alert-on" data-kind="${kind}" ${attr('checked', settings[kind].on)}><span><b>${label}</b><small>${about}</small></span></label>
      <input type="time" data-change="alert-time" data-kind="${kind}" value="${settings[kind].time}" aria-label="${label}, time" required></li>`)}</ul></section>`;
}

const change = (kind, values) => commit(() => { data.alerts = { ...data.alerts, [kind]: { ...alertSettings(data)[kind], ...values } }; }, { quiet: true });

async function act(work, done) {
  busy = true;
  render();
  try { await work(); toast(done); } catch (e) { toast(e.message, { bad: true }); } finally { busy = false; render(); }
}

export function installAlerts() {
  onAction({
    'alerts-on': () => act(turnOn, 'Alerts are on'),
    'alerts-off': () => act(turnOff, 'Alerts are off on this device'),
    'alerts-test': () => act(sendTest, 'Sent. It should show in a few seconds'),
  });
  onChange({
    'alert-on': el => change(el.dataset.kind, { on: el.checked }),
    'alert-time': el => { if (el.value) change(el.dataset.kind, { time: el.value }); },
  });
}
