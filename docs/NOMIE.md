# Time It and Nomie

Where this prototype does what Nomie does, where it goes further, where it does something else, and what is still missing. It is written for whoever builds the next version, on whatever system, so it describes behaviour and data rather than screens in Svelte.

**The rule for the next version:** someone who comes from Nomie finds everything Nomie could do, except [two things left out on purpose](#decided). Spans, contexts and the rest are added on top, and nobody has to use them to get what they had.

**Where it stands:** everything on the list is there. Apart from the two things left out on purpose, whoever knows Nomie finds all of it. The translations are the least certain part: nobody who speaks them has read them yet. [What to build](#what-to-build-to-be-a-superset) has the list.

| To find out | Read |
| --- | --- |
| How it compares with Nomie | This file |
| What was tried, what worked and why | [FINDINGS.md](FINDINGS.md) |
| The data, field by field | [FORMAT.md](FORMAT.md) |

## What was compared

- **Nomie** is Nomie 6, the last version, from its public source: [open-nomie/nomie6-oss](https://github.com/open-nomie/nomie6-oss) at `10c6b15`. Its hosted service ended in February 2023. A fork, [Daily Nomie](https://github.com/dailynomie/nomie6-oss), went on from there and was not looked at
- **The prototype** is this repository at `8ebbb54`. It shares no code with Nomie. It only reads its backups and follows its way of writing
- Both were compared by reading code, not by using them side by side. How each reads the same text was tried by running it ([below](#the-same-text-read-differently))
- Nomie 2 to 5 were not compared. Something they had and Nomie 6 dropped would not show up here

## How the prototype fits together

Three kinds of things carry everything (`src/core/types.ts`):

| | What it is | In Nomie |
| --- | --- | --- |
| **Note** | A moment, with text: `Slept badly #mood(2) @sam` | A log |
| **Span** | A stretch with a start and maybe an end. One without an end is running | Nothing. A timer ends up as a number in a log |
| **Tracker** | What a `#tag` means and how to ask for it | A tracker |

- **The text is the truth, as in Nomie.** Values live in it, and totals, charts and contexts are worked out from it. So the data can be read without the app
- **Notes hang on spans.** Laps, pauses and answers to questions are notes with a `span` and a `mark` (`start`, `lap`, `pause`, `resume`, `end`)
- **Cards** add what text cannot say: nouns for `@`, contexts for `+`
- **Boards, themes, nudges, settings and plugins** are rows like all others, so one way of storing, syncing and exporting serves them all

| Part | What it does | For the next version |
| --- | --- | --- |
| `src/core` | Reading text, units, spans, contexts, statistics, import, export, merging. No browser code | Port it, with its tests in `tests/unit` |
| `src/state` | What is loaded, and everything a person can do to it | Port the behaviour |
| `src/platform` | Storage, camera, speech, sync connections | Replace with what the system has |
| `src/screens`, `now`, `days`, `insights`, `more`, `ui`, `inputs`, `charts` | What one sees | Build again, after the questions in [Lab](#open-questions-from-the-lab) are settled |

## Feature by feature

- **Further**: does what Nomie does, and more
- **Same**: nobody would miss anything
- **Partly**: some of it is there
- **Missing**: to be built
- **Different**: replaced on purpose, and [decided](#decided) to stay that way
- **Opt-in**: left out of the prototype on purpose, and [decided](#decided) to come back as something one switches on

### Logging

| Nomie | Here | What is different |
| --- | --- | --- |
| Tap a tracker to log it | **Further** | Every tap can be undone |
| Tally, value, range, pick list, timer, combo | **Further** | Also yes/no and words, 17 controls to choose from, and words along a scale |
| Pick lists that contain `#`, `@` or `+` | **Same** | Chosen ones count as themselves too. Headings as well |
| Free text with `#`, `@`, `+` and completion | **Further** | Also Markdown, voice and pictures, and text that is sorted into entries afterwards |
| Sum or mean for a day | **Further** | Also last, highest, lowest, and how far a meter rose |
| About 60 units, as labels | **Further** | Units are converted: `#water(12oz)` counts in ml. Anything else works as a name |
| A default value | **Further** | Where none is set, the usual or the last one is offered |
| Save on Tap | **Same** | Holding the tile still asks |
| Also Include: adds text to each log | **Further** | Also for stopwatches, with how long it took |
| Ignore zeros when averaging | **Same** | |
| Arithmetic: `#pages(10+5)` | **Same** | |
| Log for another time | **Same** | And keeps when it was really written down |
| Where it was logged, map picker, favourite places | **Further** | Any place with a card can be chosen. The map works without the internet and shows no streets until someone allows OpenStreetMap |
| Todos with `[ ]` anywhere | **Same** | All of them under More → To do |
| Pin a log to the top of its day | **Same** | |
| Positivity score, by rule or by hand | **Same** | Worked out from the trackers, so changing your mind changes the past too. Only a score given by hand is kept |
| Mind, Body and Spirit per tracker | **Same** | One can be for several |
| Writing prompts, own ones, by time of day | **Same** | Under Theme, and offered when someone begins to write |

### Trackers, tabs, people and contexts

| Nomie | Here | What is different |
| --- | --- | --- |
| Name, emoji, colour, scale with labels | **Same** | Eight colours instead of any |
| A picture instead of an emoji | **Same** | |
| Duplicate a tracker, share it as a file | **Further** | Also as a link that carries all of it. What it asks for or is made of comes along |
| Tabs, sorted by hand | **Further** | Also groups, sizes, and tabs that open at their time of day |
| People and contexts on a tab | **Same** | A context that goes on says which day it is |
| Tabs for all trackers, people or contexts | **Same** | |
| A tracker library | **Further** | About 130 single ones, found by other words for them too, and 13 sets |
| Templates with trackers, tabs, dashboards and goals, also from a link | **Same** | Opens those of Nomie as well. A link holds the template itself, so no server is asked. Nomie loads one from an address, which this does not |
| People with notes and when they were last mentioned | **Further** | Also places and things, and how they compare |
| Contexts with a length in days | **Further** | See [Contexts](#contexts-that-last) |
| Several timers at once, with a list | **Further** | See [Spans](#spans) |

### Looking back

| Nomie | Here | What is different |
| --- | --- | --- |
| Timeline by day, edit and delete | **Further** | As a list, a calendar or ribbons of two weeks, with times that can be dragged |
| Search, with recent searches | **Further** | By `#`, `@`, `+`, dates, phrases and what must not be in it. Finds stretches of time as well |
| On This Day | **Further** | Also a month and half a year ago |
| Charts by day, week, month, 3 or 6 months, year | **Further** | For trackers, stopwatches, people, contexts and how good it was |
| Time of day, and what goes with what | **Further** | Sentences that say how sure they are, with a delay of days if there is one |
| Moving averages, running totals, trends, log scale | **Same** | |
| Map of where something was logged | **Same** | Offline, with streets once allowed |
| Calendar of one tracker | **Further** | Darker for more |
| Several dashboards, 12 widgets, time ranges | **Opt-in, same** | Also goals, and what a day was spent on |
| Goals: at least, at most or exactly so much a day | **Opt-in, further** | Also by week and month, for how long something took, and for when it began or ended. Says at once how often it would have been reached before |
| Streaks and awards | **Opt-in, further** | Days kept apart, such as being ill, do not end a row. Nothing is stored, so awards are the same after an import |

Nomie's widgets are: value, latest note, bar chart, line chart, lowest and highest, map, todos, Mind/Body/Spirit, positivity, last used, text, and plugins.

### Data, settings and plugins

| Nomie | Here | What is different |
| --- | --- | --- |
| Works offline, on the device | **Same** | |
| Sync through a CouchDB server | **Different** | Directly between devices, as a file, or through an own relay. Encrypted |
| Backup and restore | **Further** | One documented JSON, with recordings and pictures |
| A reminder to back up | **Same** | After a month by default, not a week, and not if another device has it all |
| CSV export with ranges and a selection | **Further** | A row for each day or for each log. Spans have their start and end, estimates their lowest and highest |
| Import any CSV | **Further** | Guesses what each column is, and shows what would come of it first. Time sheets become spans. The same file twice adds nothing |
| Plugins | **Different** | Cannot reach the internet, so those of Nomie do not run. They can search notes, hear of new ones, keep data of their own and stand where one writes, each only if allowed. What they keep stays on one device |
| PIN lock | **Further** | Also with the face, finger or code of the device. Neither encrypts what is stored, here or in Nomie |
| Light, dark and automatic | **Same** | |
| Font size, first day of the week, metric or imperial | **Same** | The font size is for one device |
| English, German, Italian, Chinese | **Same** | Follows the browser, or is chosen in the settings. Translated by a machine and not yet read by anyone who speaks them. Sorting what was said works in English only |
| Which screen opens first | **Further** | Also a tab or one of the dashboards |
| Command palette: search, log, settings | **Same** | Ctrl or ⌘ K, or the field on top of More |

**In Nomie's code, but not working there**, so nothing to catch up with: weekly and monthly goals (always set to a day), Find and Replace (its window is commented out), sharing a log as a picture (also), and the start of a log (one second before its end, never used).

## The same text, read differently

Whoever reads Nomie's data has to know these. Tried by running this prototype's copy of Nomie's reader next to its own.

| Text | Nomie | Here |
| --- | --- | --- |
| `#mood`, no value | 1 | Mentioned, without an amount. For a tally still 1 |
| `#run(35:00)` | **35 hours** | **35 minutes** |
| `#run(7:45)` | 7 h 45 min | The same. Below 24 it takes whichever is nearer to the usual length |
| `#x(1,5)` and `#x(1,500)` | 1 | 1.5 and 1500 |
| `#pages(3-5)` | −2 | Between 3 and 5 |
| `#x(3x8)` | 3 | 24, as three times 8 |
| `#lunch($12)`, `#x(no)` | Not a number | 12 $, and the word “no” |
| `#chips.lays(2)` | `chipslays` | `lays`, a kind of `chips` |
| `#75hard`, `#5k` | A tracker | No tag, since tags begin with a letter. The import renames it to `#_75hard` |
| `#run (5)` | Two things: `run`, and a 5 | `#run` without an amount |
| `+holiday(3)` | The number 3 | Three days of holiday |
| `@home` | A person | A person, a place or a thing |

Other differences in the data:

- **A day** ends when someone goes to sleep, not at midnight. Midnight can be chosen
- **The offset** of a time has the other sign: minutes east of UTC here, west in Nomie
- **A log's time** is its end in Nomie. A span here has both
- **Untouched answers.** Nomie saves 1 for every slider, timer and list in a combo that nobody touched. The import leaves out timers and lists, and asks about scales

## What is added on top

### Spans

The main step beyond Nomie. Nomie can say that someone slept 7:45 hours. A span also says from when to when, what interrupted it, what was noted during it, and what came before and after.

| | |
| --- | --- |
| **Record** | Start, stop, pause and lap. Countdowns that go on, stop or start the next one, with long breaks |
| **Write** | `#run(7:10-7:45)` or `#run(35m)` becomes one without a timer |
| **Ask** | Questions at the start, at each lap and at the end: how awake before, how it went after |
| **Attach** | A note finds its span by time, also shortly before or after. “Strange dream” belongs to that night |
| **Overlap** | Timers in the same lane replace each other, like tasks. Others run side by side, like work and music |
| **Correct** | Drag either end. Forgotten timers ask. Gaps in a day show as not accounted for, and can be filled |
| **Be unsure** | “About an hour” is kept as such, and a total says how far off it may be |
| **Look** | Full screen with only the time, and a dark one for the nightstand |

**What has to stay true in any system:**

1. A span without an end is running. Only the start is stored, so it is right after a restart
2. Its length is the end minus the start, less its pauses
3. Each end has its own offset, so a flight is as long as it was
4. Laps, pauses and answers are notes. A program that only knows notes loses nothing it could read
5. A day's total of a timer is a number like any other, so charts and formulas work with it, and goals can
6. Deleting a tracker or a card does not change what was written

### Contexts that last

In Nomie, `+vacation` marks a log, and its card may say it lasts some days. Here it is a stretch of days with its own start and end: `+travel(until friday)`, `+travel(to Rome, 5 days)`, `+travel(end)`. It is worked out from the notes each time.

- It can change Now: bring a tab to the front, put others away, keep reminders quiet
- Its days can be left out of the usual patterns, or compared with them
- It knows its places and people, so Paris can be compared with Rome

Together with spans, this is what answers “what was going on at the time?”: the span it happened in, the context it fell into, and who and what was there.

### The rest

| | | More |
| --- | --- | --- |
| **Amounts** | Kinds (`#coffee.latte`), parts (`#sandwich(#bread(2 slices))`), nutrition from a packet, one value worked out from others | [Units](FINDINGS.md#units-kinds-and-parts), [Formulas](FINDINGS.md#one-value-from-others) |
| **Not exact** | `#calories(~500)`, `#calories(400-600)` | [What is not exact](FINDINGS.md#what-is-not-exact) |
| **Just talk** | Say everything in one go. It is sorted on the device, and can be looked over | [Talk first](FINDINGS.md#talk-first-sort-later) |
| **Insights** | Patterns corrected for the many that were tried, so fewer are chance | [Keep](FINDINGS.md#keep) |
| **Theme and nudges** | A direction for a season, and small things to try, judged by whether they change anything | [Keep](FINDINGS.md#keep) |
| **Alerts** | What a device may tell, and how | [Alerts](FINDINGS.md#alerts) |
| **Assistants** | Off. They see only what is allowed | [README](../README.md) |

## What to build to be a superset

Every row above that says **Partly**, **Missing** or **Opt-in** is in here once, plus what the import loses. The order is a suggestion: first what cannot be made up for later, then what people would miss soonest. Tick off what is done, and change its row above.

### 1. Lose nothing on the way in

First, because whoever moves over early cannot easily catch up: a later backup adds what is new, and does not go back to what is already there.

- [x] **1.1** Keep the original backup next to what it became, so a later version can pick up what had no place yet
- [x] **1.2** Name everything that is left out. That is now only plugins, awards (worked out again), layouts of tables, and pictures that are not in the backup
- [x] **1.3** Bring in tabs as tabs
- [x] **1.4** Go back to the kept original whenever something below gets a place. Each of those is only done when the import fills it: goals, dashboards, templates, awards, saved searches, prompts, pinned notes, scores, pictures, added text, own units, and the length of contexts

### 2. Logging and trackers

- [x] **2.1** A default value
- [x] **2.2** Save on Tap, for each tracker
- [x] **2.3** Also Include: text added to each log, with its value
- [x] **2.4** Ignore zeros when averaging
- [x] **2.5** `#`, `@` and `+` in pick lists
- [x] **2.6** Pinned notes, at the top of their day
- [x] **2.7** Todos with `[ ]` anywhere in a note, and all of them in one list
- [x] **2.8** People and contexts as tiles
- [x] **2.9** Tabs for all trackers, all people and all contexts
- [x] **2.10** A usual length on the card of a context
- [x] **2.11** Duplicate a tracker
- [x] **2.12** Pictures for trackers, people and contexts
- [x] **2.13** Choose another place while logging, from a map or from known ones

### 3. Looking back

- [x] **3.1** On This Day
- [x] **3.2** Search with filters for tags, people, contexts and dates, past the last 40, and with recent searches
- [x] **3.3** A calendar for each tracker
- [x] **3.4** Charts by day, week, month, 3 or 6 months and year
- [x] **3.5** Moving averages, running totals, trends and a log scale
- [x] **3.6** A map of where something was logged
- [x] **3.7** Positivity. Worked out from rules on the tracker, and only a score given by hand is stored
- [x] **3.8** Mind, Body and Spirit. Also worked out from the tracker

### 4. Opt-in

- [x] **4.1** Goals: at least, at most or exactly so much. Also by week and month, and for spans: “at least 7 hours of sleep”, “in bed before 23:00”
- [x] **4.2** Dashboards: several, with Nomie's widgets and ranges, where a span is as good a source as a number. Needs 2.7, 3.4, 3.6, 3.7 and 3.8 for all of the widgets
- [x] **4.3** Streaks and awards

### 5. Settings

- [x] **5.1** All text in one place. Early, since it grows with everything else
- [x] **5.2** German, Italian and Chinese. Needs 5.1
- [x] **5.3** PIN, or the lock of the system
- [x] **5.4** Font size
- [x] **5.5** First day of the week. Before 3.3, 3.4 and weekly goals
- [x] **5.6** Metric or imperial
- [x] **5.7** Which screen opens first

### 6. Sharing, and the rest

- [x] **6.1** Share a tracker as a file
- [x] **6.2** Templates with trackers, tabs, dashboards and goals, also from a link. Needs 4.1 and 4.2
- [x] **6.3** Single trackers in the library
- [x] **6.4** Import any CSV
- [x] **6.5** CSV with a row for each log, a range and a selection
- [x] **6.6** A reminder to back up
- [x] **6.7** Own writing prompts, by time of day
- [x] **6.8** Command palette
- [x] **6.9** Plugins that search, react to new notes, keep data of their own and stand in the capture menu. Still without the internet, as [decided](#decided)

## Decisions to make

In these the prototype disagrees with Nomie on purpose, so “a superset” and “what we learned” pull in different directions.

### Decided

**Goals, streaks and awards, and dashboards come back, as opt-in,** and are built like that.

| | The prototype's way, which stays | Nomie's way, to switch on |
| --- | --- | --- |
| Goals | A theme cannot be failed | A target for each day |
| Streaks and awards | Days in a row are never counted | Counted and celebrated |
| Dashboards | Insights chooses, and stays quiet when unsure | Everyone builds their own, on a screen of its own |

- Each has its own switch. Off means it is nowhere to be seen, and nothing asks to switch it on
- They only look at notes and spans that are there anyway. So switching one on covers the past too, and switching it off loses nothing
- They start switched off, except for someone whose Nomie backup uses them

**CouchDB sync and plugins with internet access stay out.** These are the two places where it is not a superset of Nomie, and people who come from there have to be told.

| | Instead | What someone from Nomie loses |
| --- | --- | --- |
| CouchDB | Sync between devices, as a file or through an own relay. Old data comes in through a backup | Their own server no longer works for this |
| Plugins with internet access | Plugins that are shut in, and see only what they were given | Nomie's plugins do not run |

Plugins still have events, search, storage and a place in the menu. Reading notes, names in them, and hearing of new ones each have a switch.

### Also decided

| Question | Answer |
| --- | --- |
| `#mood` without a value | No amount. Nomie counts 1. The import writes that 1 down where things are counted up (`#cookies` becomes `#cookies(1)`), so the totals stay. Not for scales, averages and anything with a unit, since nobody meant 1 kg |
| Deleting | Can be taken back for 30 days, under **More → Deleted**. After that, or with “Delete for good”, nothing of it is left |
| Deleting on a phone that only collects | Stays on the phone, if it is switched on there. What the computer has, it keeps. What it does not have yet, it never hears of. What the computer deletes goes on the phone as well. [More](FINDINGS.md#deleting-on-two-devices) |

### Still open

| Question | The prototype | To decide |
| --- | --- | --- |
| Does a phone that only collects need what was written elsewhere? | It gets everything | If not, it would hold less when it is lost, but could not show it either |

### Open questions from the Lab

The prototype has several working answers to each of these, and nobody has chosen yet. It starts with the first. The next version needs one answer, or a setting (`src/lab/list.ts`).

| Question | Answers that work |
| --- | --- |
| How is Now laid out? | Grid · one big timer · rows |
| What does a running timer show? | Digits · bar against the usual · laps · rings |
| How does a countdown show what is left? | Disc · bar · digits |
| How does one lap without looking? | A button · anywhere on the timer |
| When do the questions at the end come? | Right away · in the tile · whenever |
| How are several asked at once? | One card · one at a time · a sentence |
| How is a time corrected? | Nudge · ring · fields |
| When does what one says become numbers? | Afterwards · while typing |
| How does a note find its timer? | By time · by choice |
| How does a day look back? | List · calendar · ribbons |
| How do insights speak? | Sentence and chart · sentences · one a day |

## Before calling it a superset

- [x] Every row above that says **Partly**, **Missing** or **Opt-in** is built, or someone decided against it and it says so here
- [ ] A backup that uses every feature of Nomie comes in, and whatever does not fit is named
- [ ] Someone can use it for a week as they used Nomie, without ever starting a timer
- [ ] The same backup gives the same totals in both, or a reason for each difference. The [import](FINDINGS.md#coming-from-nomie) already checks this
