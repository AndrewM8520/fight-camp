// The More screen: alerts, goals, week notes, sync, backup and the API key
import { $, html, show, download } from '../lib/dom.js';
import { onAction, onSubmit, onChange } from '../lib/actions.js';
import { todayISO } from '../lib/dates.js';
import { data, save, withoutSecrets, restoreBackup } from '../services/store.js';
import { PLANNED_BLOCKS, FULL_WEEK, blockLabel } from '../core/plan.js';
import { sortLogs } from '../core/merge.js';
import { imageFor, moveImagesOut } from '../services/photos.js';
import { signIn, signOut, isSignedIn, onSignInNeeded } from '../services/auth.js';
import { status, onSync, syncNow, showIdleStatus, parseFirebaseConfig } from '../services/sync.js';
import { getKey, setKey, clearKey } from '../services/claude.js';
import { addView, commit, render, currentView, isTyping } from './app.js';
import { alertsPanel, isInstalled } from './alerts.js';
import { toast } from './celebrate.js';

const PROFILE_FIELDS = [
  ['height', 'Height (cm)', 120, 230], ['age', 'Age', 13, 99],
  ['goalWeight', 'Goal weight (kg)', 40, 200], ['benchGoal', 'Bench goal (kg)', 20, 300],
];
const defaultNote = name => FULL_WEEK.flat().find(b => b.name === name).detail;

function accountPanel() {
  if (!data.firebaseConfig) return html`<p class="note">Everything is saved on this device. Set up sync to share it between your phone and laptop.</p>`;
  if (isSignedIn()) {
    return html`<p>Signed in as <b>${data._auth.email || 'you'}</b> <button class="link" data-action="sign-out">Sign out</button></p>
      <details><summary>Your user ID, for the Firestore rules</summary><code class="copyable">${data._auth.uid || ''}</code></details>`;
  }
  return html`<form data-submit="sign-in"><p class="note">Sign in so only your account can read your data.</p>
    <label>Email<input type="email" name="email" autocomplete="username" required></label>
    <label>Password<input type="password" name="password" autocomplete="current-password" required></label>
    <button class="button">Sign in</button></form>`;
}

function renderMore() {
  const key = getKey();
  show('view-more', html`<h1 class="page-title">More</h1><div class="columns"><div>
    ${alertsPanel()}

    <section class="panel"><h2>Goals</h2><form data-submit="profile"><div class="field-pair">
      ${PROFILE_FIELDS.map(([k, label, min, max]) => html`<label>${label}<input type="number" name="${k}" value="${data.profile[k]}" min="${min}" max="${max}" step="any" inputmode="decimal" required></label>`)}</div>
      <p class="note">These set your food targets and the goal lines on your charts.</p><button class="button">Save goals</button></form></section>

    <section class="panel"><h2>My week</h2><form data-submit="week-notes"><p class="note">Class times or anything else you want to see on the day.</p>
      ${PLANNED_BLOCKS.map(name => html`<label>${blockLabel(name)}<input type="text" name="${name}" value="${data.planNotes?.[name] || ''}" placeholder="${defaultNote(name)}"></label>`)}
      <button class="button">Save week</button></form></section>
  </div><div>
    <section class="panel"><h2>Sync</h2><p class="sync sync--${status.tone}" id="syncStatus">${status.text}</p>${accountPanel()}
      ${data.firebaseConfig ? html`<button class="button button--quiet" data-action="sync-now">Sync now</button>` : ''}
      <details><summary>${data.firebaseConfig ? 'Change the Firebase project' : 'Set up sync (free, about 5 minutes)'}</summary>
        <ol class="steps"><li>Create a project at console.firebase.google.com on the free Spark plan.</li><li>Add a web app and copy its <code>firebaseConfig</code>.</li>
        <li>Create a Firestore database in production mode.</li><li>Under Authentication, turn on Email/Password and add yourself as a user.</li>
        <li>Paste the config here, save it, then sign in above.</li><li>Lock the database to your user ID with the rules in docs/setup.md.</li></ol>
        <form data-submit="firebase"><label>Firebase config<textarea name="config" rows="6" spellcheck="false" required>${data.firebaseConfig ? JSON.stringify(data.firebaseConfig, null, 2) : ''}</textarea></label>
        <button class="button">Save and sync</button></form></details></section>

    <section class="panel"><h2>Backup</h2><p class="note">A file with all your logs and photos. Your sign-in and API key are left out.</p>
      <div class="buttons"><button class="button button--quiet" data-action="export">Save a backup</button><button class="button button--quiet" data-action="import">Restore a backup</button></div>
      <input type="file" id="importInput" accept="application/json,.json" data-change="import-file" hidden></section>

    <section class="panel"><h2>Claude API key</h2><p class="note">Used for meal estimates and Russian chat. It's saved on this device and in your own cloud sync, so your phone and laptop share it.</p>
      <p class="sync sync--${key ? 'good' : 'idle'}">${key ? `Saved, ending in ${key.slice(-4)}` : 'No key yet'}</p>
      <form class="inline-form" data-submit="api-key"><input type="password" name="key" placeholder="sk-ant-…" aria-label="Claude API key" autocomplete="off" required><button class="button button--small">Save</button></form>
      ${key ? html`<button class="link" data-action="clear-key">Remove the key</button>` : ''}</section>

    ${isInstalled() ? '' : html`<section class="panel"><h2>Put it on your phone</h2><p class="note">iPhone: open this page in Safari, tap Share, then Add to Home Screen. Android: open the Chrome menu and tap Install app. It works without signal once it's installed.</p></section>`}
  </div></div>`);
}

async function exportBackup() {
  const backup = withoutSecrets(data);
  backup.photos = await Promise.all(data.photos.map(async p => ({ ...p, src: await imageFor(p) || undefined })));
  download(`fight-camp-backup-${todayISO()}.json`, JSON.stringify(backup, null, 2), 'application/json');
  toast('Backup saved');
}

async function importBackup(input) {
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  try {
    const content = JSON.parse(await file.text());
    // A small file with only planNotes fills in My week and touches nothing else
    if (content.planNotes && Object.keys(content).length === 1) {
      commit(() => { data.planNotes = { ...data.planNotes, ...content.planNotes }; }, { message: 'Week notes added' });
      return;
    }
    if (!confirm(`Replace everything in the app with ${file.name}?`)) return;
    restoreBackup(content);
    sortLogs(data);
    await moveImagesOut();
    save();
    render();
    toast('Backup restored');
  } catch (e) {
    toast(e instanceof SyntaxError ? "That file isn't a Fight Camp backup" : e.message, { bad: true });
  }
}

export function installMore() {
  addView('more', renderMore);
  onSync('status', () => {
    const el = $('syncStatus');
    if (el) { el.textContent = status.text; el.className = `sync sync--${status.tone}`; }
  });
  onSignInNeeded(() => { if (currentView() === 'more' && !isTyping()) render(); });
  onAction({
    'sync-now': syncNow,
    'sign-out': () => { if (confirm('Sign out on this device? Sync stops here until you sign in again.')) { signOut(); render(); } },
    export: exportBackup,
    import: () => $('importInput').click(),
    'clear-key': () => { if (confirm('Remove the key from this device and your sync?')) { clearKey(); render(); toast('Key removed'); } },
  });
  onChange({ 'import-file': importBackup });
  onSubmit({
    profile: form => commit(() => {
      data.profile = { ...data.profile, ...Object.fromEntries(PROFILE_FIELDS.map(([k]) => [k, Number(form.elements[k].value)])) };
    }, { message: 'Goals saved' }),
    'week-notes': form => commit(() => {
      data.planNotes = Object.fromEntries(PLANNED_BLOCKS.map(name => [name, form.elements[name].value.trim()]).filter(([, note]) => note));
    }, { message: 'Week saved' }),
    'sign-in': async form => {
      const button = form.querySelector('button');
      button.disabled = true;
      try {
        await signIn(form.elements.email.value.trim(), form.elements.password.value);
        render();
        toast('Signed in');
        syncNow();
      } catch (e) {
        toast(e.message, { bad: true });
      } finally { button.disabled = false; }
    },
    firebase: form => {
      try {
        data.firebaseConfig = parseFirebaseConfig(form.elements.config.value);
      } catch (e) { return toast(e.message, { bad: true }); }
      save();
      showIdleStatus();
      render();
      return syncNow();
    },
    'api-key': form => {
      try { setKey(form.elements.key.value.trim()); } catch (e) { return toast(e.message, { bad: true }); }
      render();
      return toast('Key saved');
    },
  });
}
