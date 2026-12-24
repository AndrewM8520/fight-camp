# Setting it up

The app works on its own as soon as it's open: everything is saved on that device. Sync,
the meal estimates and the Russian chat are optional.

## Put it online

Any static host works. On Netlify:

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

## Claude

Meal estimates and the Russian chat call Claude from your browser with your own API key.
Make one at [platform.claude.com](https://platform.claude.com), set a monthly spend limit
for the account, and paste the key in under More.

## Backups

More, Save a backup, downloads one file with every log and photo. It leaves out your
sign-in, the Firebase config and the API key. Restoring one replaces the logs on that
device and keeps it signed in.

A file with only `planNotes` in it just fills in My week:

```json
{ "planNotes": { "Upper A": "Garage, 6 am", "Lower": "Squat and hinge" } }
```
