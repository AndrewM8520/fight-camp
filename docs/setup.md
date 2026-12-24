# Setting it up

The app works on its own as soon as it's open: everything is saved on that device. Sync,
alerts, the meal estimates and the Russian chat are optional.

## Put it online

Any static host works for everything except alerts, which need Netlify. On Netlify:

1. Add new project, Import an existing project, and pick your copy of this repository.
2. Leave the build settings alone. `netlify.toml` has them: it runs the tests, then
   publishes the `app` folder.
3. Open the address on your phone and add it to the home screen: Share, Add to Home
   Screen on iPhone; the Chrome menu, Install app on Android.

Every push to `main` then goes live. Installed copies show an Update button when a new
version is ready.

Logs belong to the web address they were made on. If you move the app to a new address,
save a backup under More first and restore it at the new one, or sync.

## Sync between devices

This uses Google's Firebase on its free plan.

1. At [console.firebase.google.com](https://console.firebase.google.com), create a project.
2. Add a web app and copy the `firebaseConfig` it shows you.
3. Build, Firestore Database, Create database, in production mode.
4. Build, Authentication, Sign-in method: turn on Email/Password. Then Users, Add user:
   your email and a password.
5. In the app, More, Set up sync: paste the config, save it, and sign in.
6. Tap "Your user ID" and copy it.
7. In Firestore, Rules, replace everything with this, put your ID in, and publish:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/andrew/{rest=**} {
      allow read, write: if request.auth != null && request.auth.uid == "PASTE_YOUR_USER_ID";
    }
  }
}
```

8. Do step 5 on your other device.

Don't skip the rules. The synced copy includes your Claude API key, and the rules are what
keep other people out. `users/andrew` is the document the app writes to (`DOC_PATH` in
`app/js/services/sync.js`); it's a name, not an account.

The `apiKey` inside a Firebase web config isn't a secret. It only says which project to
talk to.

## Alerts

These work on the published Netlify site, with nothing to set up there. On each phone or
laptop that should get them:

1. On an iPhone, open the app from its home-screen icon. Safari itself can't get alerts.
2. More, Alerts, Turn on for this device, and allow notifications.
3. Send a test. It should show within a few seconds.

Pick which ones you want, and when, in the same place. With sync on, those choices are
shared by all your devices.

How it works: the app sends its next seven days of alerts to `/api/alerts`, and a scheduled
function sends each one when it's due. The server keeps that list and the address your
phone's push service gave it, under a random id, in Netlify Blobs. Both are deleted when you
turn alerts off on your last device, or two weeks after the app was last opened. The keys it
signs with are made the first time it's used.

The function runs every ten minutes. By Netlify's published rates that should take a small
part of the free plan's 300 credits a month, but a free site is paused when they run out, so
check Usage in Netlify after the first week. Each push to `main` also uses 15 credits.

If alerts stop: check notifications are allowed in the phone's settings, then turn them off
and on again under More. The function log is under Logs, Functions, `send-alerts`.

## Claude

Meal estimates and the Russian chat call Claude from your browser with your own API key.
Make one at [platform.claude.com](https://platform.claude.com), set a monthly spend limit
for the account, and paste the key in under More. They use Claude Haiku 5.5, and a photo
estimate should cost well under a cent.

## Backups

More, Save a backup, downloads one file with every log and photo. It leaves out your
sign-in, the Firebase config and the API key. Restoring one replaces the logs on that
device and keeps it signed in.

A file with only `planNotes` in it just fills in My week:

```json
{ "planNotes": { "Upper A": "Garage, 6 am", "Lower": "Squat and hinge" } }
```
