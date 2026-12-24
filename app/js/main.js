// Starts the app and keeps it fresh: new day, new version, changes from other devices
import { $ } from './lib/dom.js';
import { listen, onAction } from './lib/actions.js';
import { todayISO, weekStart } from './lib/dates.js';
import { data, onStore } from './services/store.js';
import { queueSync, syncNow, isStale, hasUnsent, onSync, showIdleStatus } from './services/sync.js';
import { moveImagesOut } from './services/photos.js';
import { startAlerts } from './services/push.js';
import { weekRecap } from './core/alerts.js';
import { installSprite, icon, flower } from './ui/art.js';
import { go, render, closeDialog, isTyping } from './ui/app.js';
import { toast, runUndo, bigMoment } from './ui/celebrate.js';
import { installToday, noteOpen, noteOtherDevices } from './ui/today.js';
import { installLog } from './ui/log.js';
import { installFood } from './ui/food.js';
import { installGym } from './ui/gym.js';
import { installCheckin, openCheckin } from './ui/checkin.js';
import { installProgress } from './ui/progress.js';
import { installStrength } from './ui/strength.js';
import { installPractice } from './ui/practice.js';
import { installTimer } from './ui/timer.js';
import { installNotebook } from './ui/notebook.js';
import { installRussian } from './ui/russian.js';
import { installMore } from './ui/more.js';
import { installAlerts } from './ui/alerts.js';

const SYNC_EVERY_MS = 120000;
let shownDay = null;

function startDay() {
  shownDay = todayISO();
  noteOpen();
}

function refresh() { if (!isTyping()) render(); }

onStore('save', queueSync);
onStore('error', () => toast("Couldn't save: this device is out of space. Save a backup under More.", { bad: true }));
onSync('pulled', () => {
  noteOtherDevices(data.lastOpenISO);
  refresh();
  toast('Updated from your other device');
});
onSync('photos', refresh);

onAction({
  go: el => go(el.dataset.view),
  close: el => closeDialog(el.dataset.dialog),
  undo: runUndo,
  update: () => navigator.serviceWorker.getRegistration().then(r => r?.waiting?.postMessage('activate')),
});

installSprite();
installLog(icon);
for (const install of [installToday, installFood, installGym, installCheckin, installProgress, installStrength, installPractice, installTimer, installNotebook, installRussian, installMore, installAlerts]) install();
listen();

// Tapping the dimmed area behind a sheet closes it
document.addEventListener('click', e => { if (e.target.matches('dialog.sheet[open], dialog.moment[open]')) e.target.close(); });

startDay();
showIdleStatus();
go('today');
moveImagesOut().then(moved => { if (moved) refresh(); });
if (data.firebaseConfig) syncNow();
startAlerts();
navigator.storage?.persist?.(); // ask the browser not to clear the data when space is low

// A home-screen app can sit in memory for days, so check the date each time it comes back
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    if (hasUnsent()) syncNow();
    return;
  }
  if (shownDay !== todayISO()) { startDay(); refresh(); }
  if (isStale()) syncNow();
});
setInterval(() => { if (document.visibilityState === 'visible' && isStale()) syncNow(); }, SYNC_EVERY_MS);

// Where tapping an alert takes you: ./?open=checkin when it starts the app, or a message from
// sw.js when the app was already open
const DESTINATIONS = {
  today: () => go('today'),
  checkin: () => { go('today'); openCheckin(); },
  recap: () => {
    go('progress');
    bigMoment({ art: flower('full', 'flower--big'), title: 'Your week', text: weekRecap(data, weekStart(todayISO())) });
  },
};
const openFrom = where => DESTINATIONS[where]?.();
openFrom(new URLSearchParams(location.search).get('open'));
if (location.search) history.replaceState(null, '', location.pathname);

// Offline support. A new version waits until you tap Update, so it never reloads mid-log.
if ('serviceWorker' in navigator && window.isSecureContext) {
  const offer = worker => { if (worker && navigator.serviceWorker.controller) $('updateBar').hidden = false; };
  navigator.serviceWorker.register('sw.js').then(registration => {
    offer(registration.waiting);
    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      worker.addEventListener('statechange', () => { if (worker.state === 'installed') offer(worker); });
    });
  }).catch(e => console.warn('No offline support', e));
  navigator.serviceWorker.addEventListener('message', e => openFrom(e.data?.open));
  let hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController) location.reload();
    hadController = true;
  });
}
