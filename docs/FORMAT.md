# The Time It file

One JSON object with everything in it. If there are recordings or pictures, it is a zip with that same JSON and the files next to it. **More → Your data → Everything (JSON)** writes it, and **Time It file** below that reads it.

It is meant to be read by other programs without asking anyone. There is nothing to decode, no version of a field to choose from, and no order that matters.

```
time-it.zip
├── time-it.json
└── media/
    ├── 3f9a….jpg
    └── b210….webm
```

## A small one, complete

```json
{
  "timeit": 1,
  "created": 1781553600000,
  "notes": [
    { "id": "n1", "at": 1781550000000, "off": 120, "text": "Dinner with @sam #mood(4)",
      "place": { "lat": 52.52, "lng": 13.405, "acc": 100, "name": "Home" }, "media": ["3f9a…"] },
    { "id": "n2", "at": 1781547000000, "off": 120, "text": "#hill", "span": "s1", "mark": "lap" }
  ],
  "spans": [
    { "id": "s1", "tag": "run", "start": 1781546400000, "off": 120, "end": 1781548200000, "endOff": 120 }
  ],
  "media": [
    { "id": "3f9a…", "type": "image/jpeg", "bytes": 214000, "file": "media/3f9a….jpg" }
  ],
  "trackers": [
    { "id": "mood", "tag": "mood", "label": "Mood", "emoji": "🙂", "colour": "blue", "type": "range", "min": 1, "max": 5 }
  ]
}
```

A reader that only knows `notes` and `spans` already has what happened. Everything else is about how to show it.

## What captures a moment

**`notes`**: something at a point in time.

| Field | | |
| --- | --- | --- |
| `id` | needed | Any text, different for each note |
| `at` | needed | Milliseconds since 1970 (UTC) |
| `text` | needed | What was written, with values in it. May be empty, as for a lap |
| `off` | | Minutes east of UTC where it happened. `at + off × 60000`, read as UTC, is what the clock on the wall said |
| `place` | | `lat`, `lng`, and if known `acc` (metres) and `name`. Only there if places are switched on |
| `media` | | Ids of recordings and pictures |
| `span` | | The id of the stretch it belongs to |
| `mark` | | What it does to that stretch: `start`, `lap`, `pause`, `resume`, `end` |
| `more` | | The id of an earlier note this goes on with. Do not count its values again |
| `by` | | What wrote it, if not the person: `nomie`, `plugin:…`, `agent` |
| `said` | | The id of the words it was taken from |
| `pinned` | | `true` stands at the top of its day |
| `score` | | How good it was, from -2 to 2, if someone said so by hand |

**`spans`**: something with a length.

| Field | | |
| --- | --- | --- |
| `id`, `tag`, `start` | needed | `tag` without the `#` |
| `end` | | Missing while it still runs |
| `off`, `endOff` | | As above, for each end |
| `about` | | Not exact: by so many milliseconds either way, or `true` |
| `aim` | | How long it is meant to take, in milliseconds |

Its length is `end - start`, less what lies between a `pause` and the next `resume` among its notes.

**`media`**: recordings and pictures.

| Field | | |
| --- | --- | --- |
| `id` | needed | SHA-256 of the file, so the same picture is there once, and damage is noticed |
| `type` | needed | `image/jpeg`, `audio/webm`, `audio/mp4` … |
| `file` | | Where it is in the zip. Missing if only another device has it |
| `bytes`, `seconds`, `thumb` | | Size, length, and a small preview as a data URL |

**`said`**: what was spoken or typed in one go, before it was taken apart into notes and spans. It has `at`, `text`, `place` and `media` like a note. `made` lists what it became, as `note:…` and `span:…`. The values are in those, so do not count these as well. **A recording that was sorted hangs here, and not on the notes.**

### Values in the text

As in Nomie: `#coffee` is one, `#water(2)` is two, `@sam` is someone or somewhere, `+holiday` is what is going on. The brackets can hold units, times and more, all listed at the top of `src/core/text.ts`. A reader that takes `#name(number)` and leaves the rest alone gets most of it.

## The rest

`trackers` (what a tag means), `nouns` and `contexts` (cards behind `@` and `+`), `themes`, `days`, `nudges`, `boards`, `goals`, `dashboards`, `templates` and `settings` are written as in `src/core/types.ts`. A reader can ignore any of them.

### A template

`{ "timeit": 1, "template": { "name", "about", "author", "trackers", "boards", "dashboards", "goals" } }`, with the same lists as above, without their ids. It never has anything in it that was logged, and no people. As a link, the same JSON is compressed (deflate) and written in base64url after `#/add/`. Browsers do not send that part of a link to anyone.

Not in the file: code of plugins, which device has which picture, keys, and settings that allow something. A file from someone else can therefore switch nothing on.

## Two times for each thing

Anything may also have `written`, when it was first written down, and `changed`, when it was last changed. `changed` is missing if it never was. A program that writes such a file can leave out both.

Bringing in a file goes by them:

- the same `id` in both: the one changed last counts, whole
- the same file twice: nothing happens
- deleted here: stays deleted
- cannot be read: is left out, counted, and said

## How large it is

A made-up year in Nomie, 6,304 logs:

| | Bytes per entry | Whole | Compressed |
| --- | --- | --- | --- |
| Backup of Nomie 6 | 243 | 1.53 MB | 174 kB |
| **This file** | **168** | **1.02 MB** | **123 kB** |
| What syncing sends | 191 | 1.16 MB | 151 kB |
| What it sent before | 295 | 1.79 MB | 221 kB |

`SHOW=1 npx vitest run --disable-console-intercept tests/unit/plain.test.ts` prints it again.

Syncing needs more because each field has the time it was last set, so that two devices can change the same note at once. In nearly every note all of those times are the same, so it is said once (`slim` in `src/core/rows.ts`). How devices find out what to send is in [FINDINGS.md](FINDINGS.md#how-much-to-send). Recordings and pictures only ever travel once, and only to a device that lacks them.

## As a database, later

JSON is the format. The same things also fit into SQLite without a change to any of them, which was tried with 6,765 notes and spans: everything went in, and came out again as it was. Nothing in the app does this yet.

```sql
CREATE TABLE notes (id TEXT PRIMARY KEY, at INTEGER NOT NULL, off INTEGER, text TEXT NOT NULL, span TEXT, mark TEXT, more TEXT,
  lat REAL, lng REAL, acc REAL, place TEXT, "by" TEXT, said TEXT, written INTEGER, changed INTEGER);
CREATE TABLE spans (id TEXT PRIMARY KEY, tag TEXT NOT NULL, start INTEGER NOT NULL, off INTEGER, "end" INTEGER, endOff INTEGER,
  about, aim INTEGER, "by" TEXT, said TEXT, written INTEGER, changed INTEGER);
CREATE TABLE media (id TEXT PRIMARY KEY, type TEXT NOT NULL, bytes INTEGER, seconds REAL, thumb TEXT, file TEXT, written INTEGER, changed INTEGER);
CREATE TABLE attached (note TEXT NOT NULL, media TEXT NOT NULL, position INTEGER NOT NULL, PRIMARY KEY (note, position));
CREATE TABLE things (kind TEXT NOT NULL, id TEXT NOT NULL, json TEXT NOT NULL, PRIMARY KEY (kind, id));
```

- `place` becomes four columns, and the list of `media` a table of its own. Everything about how things are shown stays JSON, in `things`
- **Values are in the text**, so SQL can add up spans, but not `#mood(4)`. That takes one more table, `(note, tag, value, unit)`, filled by the parser of the app. It is worked out from the notes and can be thrown away, so the text stays what counts
- It is no smaller to send: 860 kB instead of 988 kB as it is, but 215 kB instead of 133 kB compressed

## From Nomie

It goes one way, from Nomie to here. Backups of Nomie 4, 5 and 6 and its CSV are read. Nothing has to be converted by hand.

| In Nomie | Here |
| --- | --- |
| `_id` | `id`, with `nomie-` in front, so a newer backup only adds what is new |
| `note` | `text`. Values are kept, and each is counted twice to be sure |
| `end` | `at`. Nomie always goes by the end |
| `start` | Left out. Nomie writes one second before the end, and never uses it |
| `offset` | `off`, with the sign turned round |
| `lat`, `lng`, `location` | `place` |
| A timer or a length, such as `#sleep(7:45:00)` | A span if it was logged when it ended, otherwise a length in the text |
| Trackers | `trackers`. Units and scales stay, colours become the nearest of eight |
| Boards | `boards`, one tab each, with people and contexts on them |
| Goals, dashboards, templates | `goals`, `dashboards`, `templates` |
| People with a note, an emoji or a name of their own | `nouns` |
| Locations | `nouns`, with their place |
| Contexts | `contexts` |
| `source` | `by: "nomie"` |

Without a place here, and said with numbers before anything is brought in: plugins, awards, which are worked out again, and pictures that are only addresses.

Nomie has no recordings or pictures in its logs, so there are none to bring.
