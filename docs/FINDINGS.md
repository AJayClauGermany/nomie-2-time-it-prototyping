# What the prototype showed

Tested in Chromium 159 and WebKitGTK 2.52.6, not on a real iPhone or Mac. What only a real device can answer is [at the end](#what-only-you-can-find-out).

## Keep

**Values live in the text.** Like Nomie, `Tired #mood(2)` is both the note and the data. Everything else is worked out from it, so exports are readable, and changing a tracker never needs a migration. Typing a tag brings up its control right under the word, and plain words (“two coffees, slept 7 hours”) are offered as values. The brackets never have to be learned.

**A stopwatch is a span, and everything else hangs off it.** Laps, pauses and answers are notes that point to a span. What is written while one runs belongs to it by time. That alone gives the texture: tossing and turning, a dream and “rested 2” all end up in the same night.

**Questions belong to moments.** Start, lap and stop each have their own list, and the last answers are one tap away (“Same as last: 8 × 40 kg”).

**Insights that know when to be quiet.** With enough trackers, something always seems to go together. The obvious approach finds connections in random data. What fixed it:

- Correcting for how many pairs were tried
- Counting neighbouring days as less than separate evidence, since moods last for days
- Comparing weekdays with weekdays, since weekends change everything at once
- Leaving out pairs that are recorded together, such as workouts and reps
- Saying “they go together, which does not say why”

Some offer one small thing to try, which becomes a nudge and is judged later by what changed.

**Direct sync without any server.** Two QR codes, one each way, connect two devices over WebRTC. The connection details are squeezed to about 100 bytes, so the codes stay easy to scan.

**Deleting wins, and leaves nothing.** Merging keeps the newest of each field. The first version kept the text of deleted notes in storage and sent it to other devices. Now a deleted row is emptied at once, and undo works from memory.

**The browser as guard.** A content policy, set before anything else runs, stops the page from talking to any address that was not allowed by hand. That covers mistakes in our own code too.

## Do not keep

| Tried                                          | Why not                                                                                                           |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Plugins with a page of their own (Nomie's way) | In Chromium they can still get data out through WebRTC, which no policy stops. They also do not load offline       |
| Relay that passes data along live              | Phone and laptop are rarely awake together. A mailbox with sealed letters works better, and is as simple           |
| The browser's private file system (OPFS)       | Missing in WebKitGTK. IndexedDB with plain bytes works everywhere                                                 |
| The browser's speech recognition               | May send the voice to its maker. It is off by default. The microphone on the phone's keyboard does the same       |
| Reminders as notifications                     | The web cannot schedule one without a push server. Nudges export to the calendar instead                          |

## Plugins

A plugin runs in a worker inside a frame without an origin. It has no page, no network and no storage. It asks for data through a gate, which only answers for trackers that were allowed, and it returns a description of what to show, which the app draws. WebAssembly works, so plugins can be written in Rust.

`tests/attack` tries to get data out: 12 ways from a worker, over 20 from a page. From the worker nothing got through in either engine. From a page, WebRTC did in Chromium. WebKitGTK has no WebRTC, so Safari still has to be tested.

One gap is left: a plugin may write to trackers it was allowed to change, so it can write nonsense. All of it can be taken back with one button.

Assistants use the same gate, plus names replaced with “person 1”, a yes for every change, and a permission that ends the same night. Places, pictures and recordings are never included. The way with the least risk needs no connection at all: “Copy for a chat” shows the exact text first.

## Sync

|                    | Needs                         | Good for                                      |
| ------------------ | ----------------------------- | --------------------------------------------- |
| Directly           | Both open, in the same network | The first time, or without any server         |
| As a file          | AirDrop or anything else      | iPhone to Mac without setup, and backups      |
| Over your own relay | `npm run relay` and HTTPS     | Every day. Neither has to be awake            |

- All three carry the same encrypted content, with a key that only passes from screen to camera.
- After the first time, two browsers cannot find each other again on their own. A native app could (mDNS), which is the best reason for Tauri.
- A relay in the home network needs a certificate, because browsers only allow encryption, microphone and offline use over HTTPS. `tailscale serve 8787` is the shortest way.
- “Capture only” lets a phone delete pictures and recordings once another device has confirmed them by checksum.

## WebKit

- **Missing in WebKitGTK, so also in Tauri on Linux:** WebRTC, OPFS, `navigator.storage`, the share sheet, speech recognition, vibration, Temporal. The app says so, and offers another way.
- **Missing in Safari:** a QR code reader, scheduled notifications, vibration (toggling a hidden switch may give a tap on iPhones, untested), styled menus, small floating windows for pages.
- **Behaves differently:** popovers were as tall as the screen, and `MediaRecorder` only writes MP4.
- **Good enough everywhere to build on:** popovers, dialogs, container queries, `light-dark()`, growing text fields, wake lock, Web Crypto with X25519, compression streams, service workers, Trusted Types.

## Speed

On a processor slowed down four times, about a cheap phone:

|          | 4 months | 3 years |
| -------- | -------- | ------- |
| Open     | 0.4 s    | 1.6 s   |
| Start a timer | 0.15 s | 0.4 s |
| Type     | 0.06 s   | 0.06 s  |
| Insights | 0.8 s    | 0.9 s   |

Insights took 5.3 s after three years until they looked at the last 170 days only. Opening still grows with the data. If that matters, load the last year first.

## For the real app

1. Take `src/core`: data model, merging, statistics, gate. It has no browser code, so it can move to `crates/core` of the Tauri template. The tests describe it well enough to port against.
2. Start as a web app. Go native for what the web cannot do: finding devices in the network, lock screen timers (Live Activities), scheduled reminders, a widget.
3. Keep everything synced as one kind of thing (rows with stamped fields). It made the file, the relay and the direct connection the same few lines.
4. Test on slow machines. The worst bug, a note lost when the app closed right after saving, only showed there.

## What only you can find out

**Which way feels right.** I can only check that each works. For every question in **Lab → Compare**, use each option for a few days and rate it. The four that shape the app most: how Now is laid out, whether tapping anywhere laps, when the questions at the end come, and how insights speak.

**On an iPhone** (Safari, then added to the Home Screen):

- **Lab → This browser → Copy results**. It fills most gaps in this document.
- Tap a running timer → **Lock screen controls**. Do they show, and does “next track” lap?
- **Devices → As a file** → AirDrop to a Mac. Does it open there without fiddling?
- **Devices → Next to each other**, with the laptop. Does iOS ask for access to the local network?
- Scan a code with the normal camera app. It opens Safari, whose data is separate from the Home Screen app. Is that confusing?
- Is a sleep timer still right after a night with the app closed? It should be: only the start is stored.

**Decisions**

- Is it fine that insights only look at the last 170 days?
- Should deleting win even if the same note was edited later on another device? It does now.
- Are plugins that draw themselves worth the risk? I would leave them out.
