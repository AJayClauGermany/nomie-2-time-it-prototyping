# Time It, prototype

A place to find out what Time It should be: stopwatches first, habit tracking around them, and everything on your own device. It is meant to be thrown away. What was learned is in [docs/FINDINGS.md](docs/FINDINGS.md). How it compares with Nomie, and what is missing to do all that Nomie does, is in [docs/NOMIE.md](docs/NOMIE.md).

It is a static site without a server, an account or a UI framework. Svelte is the only library in the page, plus a QR code reader that loads when a browser has none, and ONNX Runtime if you fetch a model.

## Try it

1. Start with **Sleep**. Press Start, put the phone away, press Stop in the morning.
2. To see the rest without waiting a month, open the lab (the flask, or **More → Lab**) → **Time and data** → **30 days**. That can be undone.
3. The flask is on every screen. It switches that screen to another way of doing the same thing, and lets you say which works. **Lab → Compare** collects your answers, and copies them as text.

| Where                 | What to look at                                                                   |
| --------------------- | --------------------------------------------------------------------------------- |
| **Now**               | Tap a tile to log it, hold it for the details. Hold a timer to start or stop it     |
| A timer               | Start, lap, pause and stop. Questions before, at each lap and after                |
| **Add**, on Now       | Ready-made sets, or your own: a stopwatch, a countdown, a scale, a choice …        |
| Add → **Focus and breaks** | Countdowns that go on past zero, stop, or start the next one                  |
| The field below       | Words, `#mood(4)`, `#meds(2 at 8:15)`, `@sam`, `+home`, Markdown, voice, pictures.                     |
| **More → Just talk**  | Say everything in one go. It is sorted afterwards, with before and after side by side. “I'm ill”, “we're off to Rome until Friday” and “Mom is visiting for three days” go on for those days |
| Add → **Several numbers at once** | `#pressure(120/80)`, `#jog(5km 28:00)`, `#lift(3x8 40kg)`. What it is taken for shows while you type |
| **≈ Not exact**, under a value | “About 500”, or from 400 to 600 with a slider that has two ends. In text `#calories(~500)`, `#calories(400-600)`, `#run(30-40min)`. Or say it: “slept six or seven hours”. A day's total says how far off it may be |
| A note → **When this was written down** | The moment it was really entered, also if it was filled in later. Nothing can change it |
| Add → **Coffee, by the gram** | Parts with amounts in any unit, caffeine worked out, the same cup an hour later |
| Add → **From the packet** | Nutrition facts. `#cookies(6)`, `(2 servings)`, `(68g)` and `(320kcal)` are all the same, and calories, fat and the rest follow. For anything else: its settings → **On the packet**, typed or pasted from a photo of the label |
| Add → **What is on the plate** | Kinds (`#chips.doritos.cool_ranch`), parts (`#sandwich(#bread(2 slices))`), a group |
| Now → **Arrange**     | Tabs, each with its time of day if you like. Groups, sizes, order                 |
| A running timer → the corners | Zen: only the time. The gear in it chooses what else is there              |
| `@office` in a note   | A card for people, places and things. All of them are under **More**               |
| Add → **Things you read off** | `#body_weight(71.2)`, where the last one counts. `#odometer(12034)`, where the difference does |
| Now → **+** under the date | What is going on for days: `+travel(until friday)`, `+travel(to Niagara Falls, 5 days)`. It shows in charts, and what was different then. Tap it for its places and people, how places and people compare, and for what it puts away on Now |
| **Days**, **Insights** | How time went, and sentences that say how sure they are                          |
| **Theme**             | A direction for a season instead of goals, with small things to try                |
| **If you want it**    | Goals, dashboards, streaks and awards. Off until someone switches them on          |
| **More → From Nomie** | Your backlog, tried in a copy first. Time and surveys become timers and cards      |
| **More → Alerts**     | What this device may tell you, how, and what works while it is locked              |
| **More → Settings**   | When a new day begins, text size, units, first day of the week, what opens first, a lock, and the language: English, German, Italian or Chinese |
| **More → Devices**    | Phone to laptop: directly, as a file (AirDrop), or over your own relay. Each one can send and receive, only send or only receive, and carry only some tabs |
| **More → Deleted**    | Bring back what was deleted in the last 30 days. Devices has a switch for a phone that only collects |
| **More → Permissions** | Camera, microphone and others: what is allowed, why not, and switches            |
| **More → Plugins**    | Code from others that cannot reach the internet, and sees only what you allow      |
| **More → Templates**  | What you track, without what you logged, as a link or a file. Opens those of Nomie |
| **Ctrl K**, or the field under More | Find or do anything: “log mood”, “start sleep”, “backup”            |
| **Your data → Any table (CSV)** | Says what it takes each column for, before anything is brought in        |
| **More → Assistants** | Off. AI that sees only what you allow                                              |
| **Lab → Controls**    | 17 ways to enter a value                                                           |
| **Lab → This browser** | What this device can do. Worth copying from an iPhone                             |

## Bring your Nomie data

1. In Nomie, **More → My Data → Backup Now**. Any size will do.
2. Here, **More → From Nomie → Choose the file**. It is read on the device and sent nowhere.
3. Look at what it found, change what is wrong, then **Try it with a copy**. Your own data stays as it is.
4. Under **Your ways of writing**, every pattern you ever used is shown once, before and after. Tap **Not right** where it is not.
5. **Keep it**, or **Throw it away**. A newer backup later adds only what is new.
6. If something is off, **Copy the report** has counts and shapes, but no notes, values, people or dates.

## Take your data out

**More → Your data → Everything (JSON)** is one file that any program can read, with recordings and pictures next to it. [docs/FORMAT.md](docs/FORMAT.md) says what is in it, and what becomes of Nomie's data.

## Publish

Merge to `main` with **Settings → Pages → Source** set to **GitHub Actions**. The workflow does the rest.

## Work on it

Needs Node.js 22.

```bash
npm ci
npm run dev
```

| Command              | Does                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------- |
| `npm run check`      | Types                                                                                       |
| `npm test`           | Logic, with random histories for merging and made-up lives for insights                     |
| `npm run e2e`        | The built app in Chromium, including two devices, a filmed QR code and hostile plugins       |
| `npm run e2e:webkit` | The built app in WebKitGTK, which Tauri uses on Linux. Needs `webkit2gtk-driver` and `xvfb` |
| `npm run models`     | Makes the small models for speech and for trackers of your own. Needs Python and `pip install -r scripts/requirements.txt`. Without them, the app sorts with rules only |
| `npm run relay`      | Your own Time It on port 8787: the app, a mailbox for your devices, and an alarm clock. It can read neither |

Run `npm run build` before the last three.

| Folder         | Contains                                                                        |
| -------------- | ------------------------------------------------------------------------------- |
| `src/core`     | Logic without a browser. The part worth keeping, or worth porting to Rust       |
| `src/models`   | Runs the small models, in a worker of the browser or in a test                    |
| `src/platform` | Everything that touches the browser: storage, crypto, microphone, camera, WebRTC |
| `src/state`    | What is on screen follows from this                                             |
| `src/inputs`   | One file for each way to enter a value                                          |
| `src/lang`     | Every text of the app in German, Italian and Chinese. Its English is the key     |
| `src/lab`      | Experiments, the time machine, and tests of the browser                         |
| `tests/said`   | Notes as people say them, and what should be found in them                       |
| `relay`        | The optional server, one file without dependencies                              |
