# fight-camp

[![CI](https://github.com/AndrewM8520/fight-camp/actions/workflows/ci.yml/badge.svg)](https://github.com/AndrewM8520/fight-camp/actions/workflows/ci.yml)
[![Licence: MIT](https://img.shields.io/badge/licence-MIT-blue.svg)](LICENSE)

The app I track my Muay Thai, lifting, food, habits and Russian in. It's a web
app that lives on my phone's home screen, works with no signal, and syncs with
my laptop. Every day I track something, a flower opens on that week's garland.

![Today, a gym session and the round timer, with made-up data](docs/images/screens.png)

## Why

I'm training towards a first Muay Thai fight, and I wanted the plan, the logs
and the progress in one place. The first version did that in a single HTML file
of 4,860 lines, in black and red. A tracker is only worth having if I keep
opening it, so this version is built around that: it should be a bit addictive.

## How it works

Fighters [wear a garland into the ring](https://www.themartialway.com.au/pre-fight-ritual/).
Here, each week is one:

- **A flower a day.** Tracking anything opens it. Training, food and habits
  all in one day is a full bloom, and a planned rest day counts as training.
- **Points and armbands.** Sessions, meals and habits earn points, and points
  earn the next armband, from white to red.
- **Nothing is ever lost.** A missed day takes nothing away, and any past day
  can still be filled in.

What it tracks:

- **Gym sessions.** Weight and reps for every set, with last time's numbers in
  grey. Ticking a set accepts them. Each lift has its own chart and history.
- **Food.** Split a batch of meal prep into portions once, then each lunch is
  one tap, and it counts what's left. Claude can estimate a meal from a photo.
- **Sleep and soreness.** A ten-second morning check-in, and what it says about
  how I feel after short and long nights.
- **Muay Thai.** Classes, a round timer with a bell, and a searchable notebook
  for what my coach fixes.
- **Russian.** Cards on spaced repetition, from hello to slang, checked against
  how often words turn up in film dialogue. Plus the alphabet, and a chat
  partner who corrects one mistake at a time.
- **Alerts.** A morning check-in, the day's training, an evening nudge and a
  Sunday recap. They skip anything that's already logged.

```mermaid
flowchart LR
    T[A tap or a form] --> C[commit]
    C --> D[(Your data<br/>on this device)]
    D --> L[One record per day]
    L --> G[Flowers, points,<br/>armband, week totals]
    G --> S[Screens]
    D <--> M[Three-way merge]
    M <--> F[(Firestore)]
    F <--> O[Your other device]
    D -->|next week's alerts| N[Netlify function]
    N -->|when it's time| P[Phone notification]
```

There's no framework and no build step: the browser runs the files as they are.
The only server code is two small functions that send the alerts.

| Folder | What's in it |
|---|---|
| `app/js/core/` | The rules: the week, points, gym history, alerts, merging, card scheduling. No screen code, so they're tested in plain Node |
| `app/js/ui/` | The screens, the drawings and the celebrations |
| `app/js/services/` | Saving, photos, sign-in, sync, alerts, Claude and sound |
| `app/js/data/` | The Russian deck and alphabet |
| `app/sw.js` | Keeps the app on the device so it opens offline, and shows alerts |
| `netlify/` | Stores the alerts each device asks for and sends them on time |
| `scripts/` | Local server, version stamp, icons and screenshots |
| `tests/` | Unit tests, and browser tests against a fake Firestore and push service |

## Getting started

You need Node 24, and Chrome for the browser tests.

```bash
git clone https://github.com/AndrewM8520/fight-camp.git
cd fight-camp
npm ci
npm start              # http://localhost:8080, with no accounts needed
npm run check          # lint, version stamp and 80 unit tests, a few seconds
npm run test:browser   # 42 tests in Chrome, about a minute
```

After changing anything in `app/`, run `npm run stamp`. It writes a new version
into `sw.js`, which is how installed copies find out there's an update. CI fails
if it's been forgotten.

Putting it online, sync, alerts, the Claude features and backups are in
[docs/setup.md](docs/setup.md).

## Design decisions

**A missed day costs nothing.** Seeing a streak break makes people
[less likely to carry on](https://www.insead.edu/faculty-research/publications/journal-articles/or-track-how-broken-streaks-affect-consumer),
so flowers and points only ever add up. The run of days is shown but nothing
depends on it, any past day can still be filled in, and a hectic week can switch
to a smaller plan that counts as a good week. Russian had its own streak, badges
and missions in the first version. Now it earns points like everything else.

**The phone decides what the alerts say.** The app works out its next week of
alerts from the logs and sends the server only that list, again after every
change. So the evening nudge disappears once something is logged, and the server
never needs to read the logs (`app/js/core/alerts.js`, `netlify/alerts-core.mjs`).

**Points are worked out, not stored.** Everything is recalculated from the logs
each time. Two devices can't disagree about the total, deleting a mistake takes
its points back, and everything logged before the garland existed already counts.

**Syncing merges instead of overwriting.** Each device remembers the last copy
both sides agreed on, so it can tell "added on the phone" from "deleted on the
laptop". Meals logged on both with no signal are both kept. One test has two
devices log and delete at random for 200 rounds and checks that they end up the
same with nothing lost (`app/js/core/merge.js`).

**Old logs come first.** Saved names, such as the storage key and the ids of
sessions and milestones, are the same as in the first version, even where the
names are odd. The browser tests start from data in the old format.

**Updates wait for a tap.** A new version downloads in the background and shows
an Update button. Reloading by itself could lose a half-written log.

**Photos are stored apart from the logs.** Browsers cap the simplest kind of
storage at about 5 MB. Photos used to share it, and once it was full nothing
could be saved, so they now have their own database on the device.

## Limitations and next steps

- It's new, so I don't know yet if it keeps me tracking. Studies of gamified
  fitness apps find a [small to medium effect](https://pubmed.ncbi.nlm.nih.gov/34893387/)
  that fades with time.
- It's built for one person. The weekly plan is in `app/js/core/plan.js`, and
  only its notes can be edited in the app.
- The Claude key is kept in the browser and in the synced copy. That's fine for
  my own app with a locked database, but not for one with other users.
- Alerts go out every ten minutes, not on the minute. Checking more often would
  use up Netlify's free allowance. If I log something with no signal, that
  evening's nudge can still arrive.
- Photo estimates of meals are rough. The numbers can be changed before saving.
- The armband colours are the app's own. Gyms grade differently.
- All the logs sync as one document, which Firestore limits to 1 MB.

## How I built it

Claude (through Claude Code) wrote the code, the tests and the drawings, and
looked up the research. I decided what the app tracks, and chose the garland
look, the armband ranks, the alerts and what to cut.

## Licence

MIT. See [LICENSE](LICENSE). The Kanit typeface is under the
[SIL Open Font License](app/fonts/OFL-kanit.txt).
