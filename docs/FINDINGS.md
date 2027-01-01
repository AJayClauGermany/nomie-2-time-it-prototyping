# What the prototype showed

Tested in Chromium 159 and WebKitGTK 2.52.6, not on a real iPhone or Mac. What only a real device can answer is [at the end](#what-only-you-can-find-out).

## Keep

**Values live in the text.** Like Nomie, `Tired #mood(2)` is both the note and the data. Everything else is worked out from it, so exports are readable, and changing a tracker never needs a migration. Typing a tag brings up its control right under the word, and plain words (“two coffees, slept 7 hours”) are offered as values. The brackets never have to be learned.

**A stopwatch is a span, and everything else hangs off it.** Laps, pauses and answers are notes that point to a span. What is written while one runs belongs to it by time. That alone gives the texture: tossing and turning, a dream and “rested 2” all end up in the same night.

**Questions belong to moments.** Start, lap and stop each have their own list, and the last answers are one tap away (“Same as last: 8 × 40 kg”).

**A countdown is a stopwatch with an aim.** Nothing else about it is different, so laps, questions, pauses and insights work without knowing about countdowns, and any stopwatch can be told to speak up after a while. What happens at zero is a choice for each: go on counting (the default, since a good hour should not be cut short), stop, or start the next. The time past zero counts, and one tap says “that was over at 18:25”. If the app was closed, it works out what happened in between, but starts at most one next timer. Otherwise it would invent a whole afternoon of focus.

**A day ends with sleep.** What happens at half past one belongs to the evening before, and “today” changes on getting up. This is only a way of looking at the data, so it can be switched to midnight or any other hour at any time. What had to be decided:

- A night is at least three hours of sleep in total. Getting up for less than that does not split it, and a nap does not end the day
- It belongs to the date on which it ends
- If a night was not recorded, a day still ends: at the fixed hour, but not before 20 hours after getting up
- Every time in an export carries its own date where someone could guess wrong

**Insights that know when to be quiet.** With enough trackers, something always seems to go together. The obvious approach finds connections in random data. What fixed it:

- Correcting for how many pairs were tried
- Counting neighbouring days as less than separate evidence, since moods last for days
- Comparing weekdays with weekdays, since weekends change everything at once
- Leaving out pairs that are recorded together, such as workouts and reps
- Saying “they go together, which does not say why”

Some offer one small thing to try, which becomes a nudge and is judged later by what changed.

**Direct sync without any server.** Two QR codes, one each way, connect two devices over WebRTC. The connection details are squeezed to about 100 bytes, so the codes stay easy to scan.

**Deleting wins, and what was deleted does not travel.** Merging keeps the newest of each field. The first version sent the text of deleted notes to other devices. Now only the fact that something is gone is sent. Each device keeps its own copy for 30 days, so that it can be brought back, and [then nothing of it is left](#deleting-on-two-devices).

**The browser as guard.** A content policy, set before anything else runs, stops the page from talking to any address that was not allowed by hand. That covers mistakes in our own code too.

## Do not keep

| Tried                                          | Why not                                                                                                           |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Plugins with a page of their own (Nomie's way) | In Chromium they can still get data out through WebRTC, which no policy stops. They also do not load offline       |
| Relay that passes data along live              | Phone and laptop are rarely awake together. A mailbox with sealed letters works better, and is as simple           |
| The browser's private file system (OPFS)       | Missing in WebKitGTK. IndexedDB with plain bytes works everywhere                                                 |
| The browser's speech recognition               | May send the voice to its maker. It is off by default. The microphone on the phone's keyboard does the same       |

## Talk first, sort later

Say or write everything in one go. The words are kept, taken apart afterwards, and each part is put where and when it belongs. Before and after stay side by side, and either can be corrected. **It works on the device, without a large language model, and mostly without any model.**

How much is found, in notes of one to four sentences. “Found” counts a fact only if the tracker and the value are right. “Right” is the share of what it found that is.

| Notes                                                 | Before: found / right | Now, with rules only | With both small models |
| ----------------------------------------------------- | --------------------- | -------------------- | ---------------------- |
| Like speech, common trackers (45, never tuned on)     | 51 % / 77 %           | **87 % / 94 %**      | 87 % / 90 %            |
| Sentences of strangers (80, never tuned on)           | 45 % / 90 %           | **85 % / 94 %**      | 85 % / 68 %            |
| Sentences of strangers with traps (90, tuned on)      | 83 % / 23 %           | 83 % / 50 %          | 83 % / 42 %            |
| Trackers of one's own, such as Takeaway (25)          | 13 % / 100 %          | 38 % / 90 %          | **75 % / 100 %**       |
| The same, others (30)                                 | 0 %                   | 0 %                  | **70 % / 100 %**       |

- **Rules do what everybody tracks.** Sleep, coffee, moods, meals and meetings are said in few ways. Rules find the number, the time, “no wait, a four”, whose coffee it was and what is only planned. They take no space and no time
- **Models are only good for what nobody could list.** That “beat two levels of Zelda” is Video games. So they are asked about nothing else, and what they find is a question with **Yes** and **No**. After a Yes the word is known, and the model is not needed for it again. Their wrong guesses in the table are such questions
- **Small models cannot tell whether it happened, or to whom.** Four were tried on 206 cases, among them the “decision model” of GLiNER (345 MB). The best was right in 79 of 100 pairs, most hardly better than a coin. A dependency parser stops 17 of 43 mistakes, but needs Python. A few patterns in code do better than all of them
- **Someone new has no trackers yet.** Common things are recognised anyway, and offered: “You also mentioned ☕ Coffee”. Without that, the time of the coffee went to the sleep before it
- **Forgetting to stop the recording broke the speech model.** After a few seconds of silence it wrote nothing at all. Long pauses are now left out before it listens

### Models on the device

| Model                                    | Does                  | To fetch | Time in this container       |
| ---------------------------------------- | --------------------- | -------- | ---------------------------- |
| Related words (potion-base-8M)           | “Candy” is Sweets     | 8 MB     | under 1 ms a note            |
| Words in a sentence (GLiNER2.5-small)    | “Zelda” is Video games | 51 MB   | 0.1 to 0.2 s a note          |
| Speech (Moonshine base)                  | Recording to English text | 63 MB | 4 s for 11 s of speech      |
| What runs the last two (ONNX Runtime)    |                       | 15 MB    | 1 to 3 s to start            |

- Everything ran in the browser, on one thread. The first two were also tried in WebKitGTK, and recording with Speech only in Chromium
- GLiNER was 295 MB. Without capitals and other languages, and in 8 bits, it is 51 MB and finds the same
- Of what is found in typed notes (87 %), 78 % is left if a computer voice reads them and Speech writes them down. Whisper base gets 5 % of the words wrong instead of 8 %, but that finds no more facts
- The tab needs 125 MB without models, up to 670 MB while sorting and about 550 MB while listening. It was 870 MB, until one step while loading was left out. 45 seconds later all of it is given back
- Models come from where the app came from, are checked, and work offline. They are not in the repository; `npm run models` makes them

### Does it need to be native?

**Not for sorting.** The rules are plain code, and could move to `crates/core`. **For speech, probably.** Things a web app cannot do on a phone: go on with the screen locked or the app closed (sorting waits, and goes on when it is opened again), use the chip for neural networks, or be sure of its memory. The speech recognition that comes with iOS and Android can work on the device too, without a model of ours. A Tauri plugin for it is the first thing to try there. Until then, the microphone on the phone's keyboard is enough: it types, and the rest is the same.

**Take this with care.** No phone was tried, so times and memory there are open. The notes and most of the rules have the same author. The voices were synthetic, clear and English. The rules only know English.

## Units, kinds and parts

Everything still lives in the text of the note, so none of this needed a new kind of data.

| Written                                             | Means                                                              |
| --------------------------------------------------- | ------------------------------------------------------------------ |
| `#water(12oz)`                                      | Kept as written, counted as 355 ml if water is in millilitres      |
| `#chips.doritos.cool_ranch`                         | Also counts for `#chips.doritos` and `#chips`                      |
| `#coffee(#grounds(18g) #water(300ml))`              | One coffee, and each part under its own name                       |

- **Weight becomes volume only if the density is known.** It is, for about twenty things found by name. An ounce of something poured is a fluid ounce. What cannot be converted is marked in the note and left out of sums, never guessed
- **Changing the unit of a tracker** keeps the meaning of older numbers without one
- **Detail is optional.** Kinds open one row at a time, and stopping early is fine. A quick tap logs at once, as before. Holding the tile opens the details, and so does “Add details” in the message after a tap, or the note itself at any time
- **“The same as at 9:10”** is set for each tracker, with a time limit. It adds the parts without counting another coffee
- Estimates such as caffeine (10 mg for each gram of grounds) are rough, and the formula can be changed

Not done: a database of food, recipes with a name of their own, and units inside formulas.

## One value from others

Give any one amount, and the rest is worked out. There is one small solver, `derive.ts`, for the simple cases and for nutrition facts.

| Known                                                        | Follows                                            |
| ------------------------------------------------------------ | -------------------------------------------------- |
| `caffeine = grounds * 10`, and the grounds                   | The caffeine, as before                            |
| The same, and the caffeine                                   | The grounds                                        |
| `speed = distance / time`, and any two                       | The third                                          |
| 1 serving = 3 cookies = 34 g = 160 kcal, and any one of them | All others, with fat, sugar, sodium and the rest   |

- **A packet is a list of amounts that are all the same**, and is stored like that on the tracker: `same: [{ n: 3, unit: 'cookies' }, { n: 34, unit: 'g' }, { n: 160, unit: 'kcal', tag: 'calories' }]`. An entry with a tag also counts for that tracker. The note only has what was said, `#cookies(68g)`
- **What was said wins.** `#cookies(3 #calories(150))` has 150 kcal, whatever the packet says, and the fat still follows. It is counted once. Before, a coffee with its caffeine written in it had it twice
- **A meal that was given calories keeps them.** What is in a lunch of 800 kcal is not added to it
- **“10 g” is never 10 g of the fat in it**, always of the thing itself. For the fat, write `#cookies(#fat(10g))`
- **A tap is one of whatever is chosen**, a cookie or a serving. If the packet cannot say how much something was, nothing is made up
- **Kinds share a packet** until one has its own: `#cookies.oreo` is like `#cookies`
- **A label is read from its text**, American or European. Phones copy text out of a photo, so that already works from a picture. A scanner in the app would only have to hand over the text

- **A packet that changes leaves the past alone.** Recipes change, and what was eaten from the old one does not. The old one is kept with the moment it changed, `sameWas: [{ until, same }]`, like units that were changed, and every note is read with the one of its time
- **It asks, if there is anything to change.** “You logged this 3 times with what stood here before. Change that too?” No is the first answer. Yes is for a typo, and can still be given later, for each packet that was kept. What a tap counts is asked about in the same way
- **Formulas do the same**, without a table of versions. There are only ever a few, so they stay with their tracker: a formula that was changed gets `until`, the new one gets `from`. A formula for whole days keeps the ones before it in `formulaWas`. An entry stores nothing about it, since its time says which one it goes by
- An entry that goes by an earlier one says so when it is opened, and leads to what changed
- The first packet something gets also counts for what was logged before, since nothing is lost by that

Not done: reading the photo in the app, looking up a barcode, and choosing between packets of the same thing.

## What goes in the brackets

Whatever people write should do. What it is taken for is shown while they write it, so the reading can be bold.

| Written                                     | Means                                                                          |
| ------------------------------------------- | ------------------------------------------------------------------------------ |
| `#pressure(120/80)`                         | Two values, in the order of the card                                           |
| `#jog(5km 28:00)`, `#jog(28:00 5km)`        | 28 minutes, and a distance of 5 km. The unit says which is which               |
| `#lift(3x8 40kg)`                           | 3 sets, 24 reps, 40 kg                                                         |
| `#meds(8am)`, `#meds(2 at 8:15)`            | Put at that time of the day, or of the day before if it is still to come       |
| `#sleep(10:30pm-6:15am)`                    | From when to when                                                              |
| `1:02:03.5`, `28:30.5`, `1h30`, `2d 3h`     | Lengths, down to fractions of a second and beyond a day                        |
| `~30`, `3-5`, `4±1`, `-2 to 3`              | Not exact, see [below](#what-is-not-exact)                                     |
| `1,5`, `1,500`                              | One and a half, fifteen hundred                                                |
| `#mood(great)`, `#mood(4/5)`, `#mood(80%)`  | A place on the scale                                                           |

- **Several values are saved the long way**, `#pressure(#systolic(120) #diastolic(80))`. Changing the parts later changes nothing that was logged, and the text can be read without the app. If one value fits nowhere, nothing is taken apart, and the field says so
- **`28:00` is minutes, `7:45` is hours.** From 24 on, the first number can only be minutes. Below, it is whichever is nearer to how long that stopwatch usually takes, once it was used three times. So 23:00 is a quick run, and hours for anything new
- **Nothing is made up.** `#coffee` is one coffee, but `#mood` was the worst mood there is and `#water` one millilitre. Now they are there without an amount, and that day is not a day with none. `#water(0)` is
- **What cannot be read no longer counts as 1.** It is marked in the note. `#walked(no)` counted as a yes, and `#run(90)` as 90 milliseconds. Notes written before are read this way too, so some totals change
- **A backup from Nomie is still read as Nomie reads it**, and every value accounted for. Only what Nomie could not read, such as `1,5`, or took for a sum, such as `3-5`, is read better, and listed as such
- **What a plugin writes is not taken apart**, since it may only write to the trackers it was allowed to

Not done: a time of day is not moved when an old note is edited, only shown. Saying “the meeting ran from two to three” is still taken for a run by whoever tracks runs, so the ready-made set has a jog instead.

## What is not exact

An estimate used to be a habit: minutes without seconds. Nobody else could know, nor could the app, and a lunch of “500 kcal” looked as sure as one from a packet. Now it is said.

- **Two steps, one button.** **≈ Not exact** under a value makes it “about”, `#calories(~500)`. Moving an end of the slider that appears makes it a range, `#calories(400-600)`. Both ends can also be typed, and any control works with it
- **Stretches of time have it too.** `#run(30-40min)` ends now and is 35 minutes long, give or take 5. For one that is there already, both ends move together, since when it was does not change
- **It is a middle, and how far off that may be.** Totals and comparisons count with the middle, as before. Which value in between is likelier is neither asked nor assumed
- **A day is less unsure than all of its parts.** Three meals of 400 to 600 are 1500, give or take 170 and not 300, since they are hardly ever all wrong in the same direction. That is not true for someone who always guesses too low
- **“About” without a range** is taken for 20 % either way when it is added up. That number is a guess of mine, and stands in one place, `ROUGHLY`
- **Said is as good as written.** “About seven hours”, “seven or so”, “sevenish”, “like seven”, “almost seven” and “at least seven” are about 7. “Six or seven hours”, “between six and seven”, “an hour or two” and “seven, give or take one” are ranges. Before, “six or seven hours” became 7. Rules only, and in the notes of `tests/said` they find exactly as much as before
- **Some of it is only a way of talking.** “Maybe a coffee” and “a couple of coffees” are one and two, and “maybe a seven” is a mood of seven, since nobody measures a mood. “Around two or three” is a time, and stays the first of them
- **It is carried on**: to what is worked out from it (caffeine, formulas), to the chart as a thin line, to CSV as `_low` and `_high`, to Markdown and back, and to assistants
- **What was habit in Nomie** can be brought along: one box when importing marks every length without seconds as “about”

- **Insights trust days with estimates less.** What counts is how far off a day may be compared with how much days usually differ. If your nights differ by an hour, one of “six to seven hours” is worth 0.8 of an exact one, and one of “about seven” a third. It takes more of them before something is said, or called clear, and it says how many there were
- **The numbers in the sentence stay the plain ones.** A meal out is guessed more often than one from a packet, and is a bigger one. If it counted less in the average too, the average would be too low
- **Checked with made-up histories**, 3000 of each kind. With exact days only, nothing changes. If all days are rough guesses, something that is not there is found in 1 of 100 instead of 4, and something that is there in 10 instead of 30. With decent ranges it is 55 instead of 64. That is the price for being more careful

Not done: a meter that was only read roughly counts as exact for what it rose. “Almost seven” and “more than seven” are about seven, without knowing on which side. A time that was only roughly so, “from about eleven to seven”, is still taken as it was said.

## When it was written down

What is filled in later says when it happened, and nothing said that it was filled in later. Now everything also has the moment it was first written down, by the clock of the device.

- **It cannot be changed**, not by an edit, a plugin, another device, or taking a deletion back. It is not a field of the row but stands beside the fields, so there is no way to write to it. If two devices disagree, the earlier one counts
- **It is out of the way**: closed, at the bottom of a note or a stretch of time, as “5 h 45 min after it was”. Plugins, assistants, CSV and Markdown do not get it. It does go to your other devices and into the encrypted file, as `made`
- **What was there before** has no such moment. Its oldest field says “by then at the latest”, and it is shown like that
- **It is as right as the clock of the device.** Someone who sets that wrong gets a wrong moment. Without a server, nobody else can vouch for it

## What a day comes to

Several values in a day become one. Adding them up is right for water and wrong for body weight.

| What counts          | For                                  | A day without any |
| -------------------- | ------------------------------------ | ----------------- |
| All added up         | Glasses of water, money              | 0                 |
| Their average        | A mood, blood pressure               | Unknown           |
| The last one         | Body weight, a bank balance          | Unknown           |
| The highest, the lowest | A lift, a resting pulse           | Unknown           |
| How far it went up   | An odometer, a power meter, a page   | Shared out        |

- **It is known by the name**, such as `#weight`, `#odometer`, `#page` or anything in °C, also for a tag that was only ever typed. Anything else is chosen in the details, and can be changed at any time, since the notes keep what was read
- **A meter is logged as it stands.** Nobody has to subtract. While typing, it says “34 km more than last time”. Lower than before means that it was set back to 0, as step counters are at night
- **What a meter did while nobody looked** is shared out evenly over those days, pale in the chart. The total is right. The days are left out of comparisons, since one reading is one observation
- **Levels get their own sentence**: “Body weight was around 70.7 kg this past week, 1.5 kg less than in the weeks before”, only if it is more than chance

Not done: how long ago something was, as a number to compare with, and totals over a week or a month.

## What is going on

A tracker says what happened. A context, with a `+`, says what it happened in, and lasts for days. It is said once, and then belongs to everything logged on those days, without a word in any of those notes.

| Written                                          | Means                                                         |
| ------------------------------------------------ | ------------------------------------------------------------- |
| `+sick`                                          | That day                                                      |
| `+travel(5 days)`, `+travel(2 weeks)`            | So many days, beginning with that one                         |
| `+travel(until friday)`, `+travel(until 3 jan)`  | Until then                                                    |
| `+travel(24 dec - 3 jan)`, `+travel(since monday)` | From when to when, whenever it is written                   |
| `+travel(start)`, `+travel(end)`                 | Until further notice, and that it is over                     |
| `+fair(9:00-17:00)`, `+travel(5h)`               | Hours of a day                                                |
| `+travel(to Niagara Falls, 5 days)`, `+travel to @paris` | Where to                                              |
| `+visitors(with mom until friday)`               | With whom                                                     |

- **It stays in the notes, like values.** The stretches are worked out from them, so nothing new has to be kept in step, and `+holiday(3)` from Nomie means what it says. Dates in words are saved as dates, since “until Friday” means another day next week
- **What was said last counts.** A week of holiday, and two days later “until Friday”, is until Friday. An end closes what goes on, and every kind of it: `+travel(end)` also ends `+travel.work`
- **A mention is not a beginning.** `+friends` at dinner is about that day. It does not go on, and is not shown as if it did. Over before noon: that day is no longer one of them
- **Nobody has to remember to end it.** After a week, or longer than it usually lasts, Now asks once. Each “still going on” makes it wait twice as long
- **It is compared with all other days**, each tracker by itself: “On days with ‘Holiday’, stress averages 1 rather than 4.5.” This is corrected for how many were tried, for weekends, and for days in a row being alike. Once is called a first impression, however clear it looks. Things only ever logged together with it are left out
- **Days like no others** can be left out of everything typical, such as those spent ill in bed. Only if someone says so, for each context. They stay in the charts and totals, with a grey band behind them, and are still compared
- **Where and with whom** are the same @ as everywhere, so a place has its card, with what went on there. Names need no @ after “to”, “at”, “in” or “with”, and are saved with one. Someone is at one place at a time, so Rome takes over from Paris and it stays one trip. People come and go each by themselves: Bob staying two days does not send Mom home
- **It can change what Now looks like**, for each context: a tab that comes to the front, and trackers or whole tabs that are put away, so that the rest moves up. This ends by itself with the context. What is put away is still offered while writing, is one tap away below the others, and is always in sight while it runs. A tab opened by hand wins
- **It can keep reminders quiet.** Those about something that is put away are quiet anyway. Countdowns, and an alarm someone set, still ring
- **Changing the days changes the notes.** The first one says from when to when, and the others no longer contradict it

### One place against another, and one person against others

“In Rome, coffee averages 3.9 rather than 1.7 in Niagara Falls.” The card of a context, and that of each place, also shows them one below the other: a dot for each day, for whatever is tracked.

- **Places are compared with each other**, not with being at home. Otherwise whatever comes with any journey would be said about each place. What is usual otherwise is drawn as a line
- **A trip and a holiday are the same here**, so Paris on a trip can be compared with Rome on holiday. Being ill at home is not
- **A night belongs to where it began.** It counts for the day of waking up, so the night before leaving would otherwise be the first one in Rome
- **One visit is a first impression**, since it was also one week, with its weather and its company. Both places need two visits before it is called likely
- **Neighbouring days are taken to be alike**, even if so few days cannot show it. In simulations, treating them as separate evidence found differences that were not there in up to a third of cases. The price is that a real difference is often only seen in the dots until the second visit
- **The cards look at all years, the sentences at the last six months**, like all others

People are compared in the same way, as in “On days with Sam, mood averages 4.2 rather than 3.1 with others”, with some differences:

- **Being mentioned is enough.** “Dinner with @maya” is a day with her. So is “thought about @maya”, which cannot be told apart. The card of a context only shows those who were part of it
- **They are compared with days with others**, not with days alone. Days without anyone are the line
- **Those always seen together are one**: “Mom and Dad”
- **The night after counts**, not the one before: “After a day with Sam, sleep typically comes to …”
- **A walk with Sam does not mean that one walks more with Sam.** What was mostly logged in the same note is left out, unless it is a rating
- **If someone was only there on holiday, it says so**, and it stays a first impression, since it may have been the holiday
- **It takes more to say something about a person.** With made-up people who had nothing to do with anything, something was claimed in 3 of 100 half years. With the limit for places, it was 1 in 10
- **It stays with the person.** Neither plugins nor assistants can read insights

Not done: places nested in others (`@italy.rome` does not count for `@italy`), and showing them in a calendar. Plugins cannot see them. An assistant that may read notes sees them in the text, as before.

### Said rather than written

“I'm ill”, “we're off to Rome until Friday” and “Mom is visiting for three days” become the same `+sick(start)` anybody can write, in the entry where it was said. Again only rules, and no model.

| Notes                                                          | Right         | Wrong detail | Missed | Invented |
| -------------------------------------------------------------- | ------------- | ------------ | ------ | -------- |
| Written before the rules, never tuned on (41, with 25 to find) | **22 of 25**  | 2            | 1      | 0        |
| Used to work on the rules (52, with 33 to find)                | 33 of 33      | 0            | 0      | 0        |
| All the other notes, about anything (380)                      |               |              |        | 4 found, all about being ill, 2 of them with the wrong length |

- **A wrong one is worse than a wrong coffee**, because it colours every day until someone notices. So wishes (“I want to go on holiday”), other people (“my son is sick”), what usually happens and what was cancelled are left alone, and an end only ends what goes on
- **What was understood is said right away**, with **Undo**: “🤒 Sick, from today”. In the sheet, each has **Not that**
- **“I'm in Berlin” is a question.** Many people live there. After a No, that place is not asked about again. With a length, or on the way there, it is not asked
- Whoever already has `+ill` or `+vacation` keeps that name. Contexts of one's own are recognised by their name: “exams are over”
- “Until Friday”, said on a Friday, is a week from then. Whoever means today says today. Written in brackets, it still is today
- With **While you type** in the Lab, it is a chip like any other

**Take this with care**, too: the notes and the rules have the same author, and only English is known. Places need a capital letter, unless they were mentioned before.

## Coming from Nomie

Nomie has no stretches of time and hardly any forms, so people made their own. This is what the import looks for, and what it becomes. Each of these is a proposal that can be changed before anything happens.

| In Nomie                                             | Here                                                                        |
| ---------------------------------------------------- | --------------------------------------------------------------------------- |
| A timer, or a number in seconds, minutes or hours    | A stretch that ends when it was logged                                      |
| The same, but logged some time later or in a survey  | A length in the note. It counts, but has no place in the day                |
| `#work_start` and `#work_end`, `#bedtime` and `#wake_up`, `#work +stop` | One stretch from the first to the second                 |
| `#sleep(23:10-7:05)`                                 | A stretch between these times                                               |
| Things tapped one after the other, each lasting until the next | A chain of stretches, if chosen by hand                           |
| A combination tracker                                | A card with the same questions                                              |
| Three or more things nearly always logged together   | A card for them                                                             |

**Nomie saves answers nobody gave.** In a survey, every slider, timer and list that was not touched is written as 1. So each survey adds one second of sleep and one “1” for the mood. The import leaves out the timers and lists, where a 1 cannot be meant. For scales nobody can know, so it shows how many there are and asks.

**A tag without a value** is 1 in Nomie, and has no amount here. Where things are counted up, the import writes the 1 down.

**Every value is counted twice**, as Nomie counts it and as Time It does, and each difference has to have a reason. The first half is Nomie's own reading of a note, compared with the original on 601 notes. Random notes with random choices are tested the same way. That found several mistakes which no example had shown.

**Years of logs are few patterns.** Nobody can check 50,000 logs, but anybody can check one example of each way to write one. My made-up eight years have 14. Yours will have more, sorted by how often they occur. The report about them can stay free of anything personal.

**A trial is worth its effort.** It is a second database, chosen at the start, so the rest of the app knows nothing about it. It would also be a good way to try out a plugin, or an assistant that may change things.

What the import changed in the app:

- A card can ask how long something took, for when it was not measured
- A list can allow several choices at once
- A filled-in card writes its own name into the note, as Nomie does, so it is known when it was filled in
- Insights look at the last months before the latest entry, not before today

People, locations and contexts become cards, if there is more in them than a name. Goals, dashboards, saved searches, prompts, pinned logs, scores and added text come along since each has a place here. Plugins do not, and the import says so. [FORMAT.md](FORMAT.md) has it field by field. A timer that still runs in Nomie has to be stopped there first.

## Alerts

No browser lets a web app set an alarm. This is how far it gets without one:

| When                      | What works                                                     | Its price                                                              |
| ------------------------- | -------------------------------------------------------------- | ---------------------------------------------------------------------- |
| The app is in front       | A bell and a message with buttons                              | None                                                                   |
| Another tab or window is  | The same, as a notification                                    | Has to be allowed. Phones pause the app soon after                     |
| The phone is locked       | A recording: silence of the right length, then the bell        | Holds the lock screen, stops music. Only for something already running |
| The app is closed         | A push from your own relay                                     | A relay on the internet, and on iPhones the app on the Home Screen     |
| On an iPhone, always      | A shortcut that starts the phone's own timer                   | Has to be made once by hand, and does not follow later changes         |
| A nudge at a time of day  | Export to the calendar                                         | Does not follow later changes                                          |

- The push is encrypted and signed on the device, long before it is due, and always has the same size. The relay and the maker of the browser learn when something is due, not what. Without a relay, nobody learns anything.
- Tested up to the door of the browser's maker: sealed, posted on time by the relay, opened again and shown. Not tested: Apple's, Google's and Mozilla's own services, a locked phone, and a tab that was hidden for hours.
- What to tell, and how, is set on each device. Only “time is up” is on at first.
- The nightstand has an alarm. I would not rely on it for a flight: it needs the screen to stay on.
- **This is the second best reason for a native app.** There, all of it is one call to the system, without a relay.

## The lock

A PIN keeps out whoever picks up an unlocked phone, and that is all it does. Before it is opened for the first time, none of the app is there, so nothing can be read off the page. But the data itself is not encrypted, and the settings say so. Encrypting it would mean that a forgotten PIN loses everything, and that alerts stop while it is locked.

After five wrong tries it makes one wait, longer each time. The face or finger of the device can open it as well, through a passkey. The PIN stays beside it, because an update or a cleared browser can lose a passkey.

## Tables from elsewhere

Nearly every app can export a CSV, and no two look alike. What worked: guess what each column is from its name **and** its contents, show the first results, and let people correct it. Two details matter most:

- **3/4/2026** is only asked about if no date in the whole file settles it
- **Every row gets a name made from what is in it**, so the same file again adds nothing, and two equal rows are still two

## Languages

Texts stay in the code as plain English, and the English text is also the key. While building, `scripts/texts.mjs` finds each one and puts a lookup around it. So nobody has to invent names for texts, English costs nothing, and only the language in use is loaded (about 125 KB). A test fails if a new text is missing in one of the lists, or a list has one that is gone.

- **Tags stay English** (`#sleep`), and only their names are translated. Otherwise two devices in two languages would not find each other's entries. A tracker keeps the name it got when it was added
- **What is written stays the same** in every language: `+travel(until friday)`
- **English only:** sorting what was said, the Lab, and what assistants get to read

**Take this with care.** The translations come from a machine. Tests find English that was left over and pages that got too wide, but not a wrong word or an odd tone. Someone who speaks the language has to read them before a release.

## Plugins

A plugin runs in a worker inside a frame without an origin. It has no page, no network and no storage. It asks for data through a gate, which only answers for trackers that were allowed, and it returns a description of what to show, which the app draws. WebAssembly works, so plugins can be written in Rust.

`tests/attack` tries to get data out: 12 ways from a worker, over 20 from a page. From the worker nothing got through in either engine. From a page, WebRTC did in Chromium. WebKitGTK has no WebRTC, so Safari still has to be tested.

Besides values, a plugin can ask for four more things. None of them opens a way out:

| | How it is kept in |
| --- | --- |
| Reading and searching notes | Off until someone allows it. Search looks only through what the plugin may see. Otherwise, a hit would tell it about the rest |
| Hearing of a new note | The same text, cut in the same way. What plugins write tells nobody, so two of them cannot keep each other busy. Only while the app is open |
| Keeping data | 100 KB each, on this device only. If it was synced, a plugin that counts how often it was drawn would never let two devices rest |
| Standing where one writes | It may put text in the field. The person saves it |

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

### How much to send

1. **A counter says what is new.** Each device numbers its changes, and remembers how far it has read the other one. That is one number, and all that is needed nearly always
2. **A sum says whether that was enough.** A counter cannot notice what got lost: a phone that was full, a crash after which the same numbers are used again, a browser restored from a backup. Before, such an entry never came back. Ids alone would not tell either, since an older version of a note has the same one. So each entry is boiled down to a number made of its id and the time of each field, and everything is added up
3. **Groups say where to look.** If the sums differ, or the two have not met, the ids are sorted into groups of about 16, and only groups with a different sum are sent

A made-up year, 6,071 entries, in bytes over a direct connection, both ways:

| | Before | Now |
| --- | --- | --- |
| The first time | 1,870,701 | 196,143 |
| One new note | 851 | 949 |
| The first time, but both have the same from a third device | 3,741,056 | 6,280 |
| One entry got lost | never noticed | 7,538 |

- Over a relay, the answer to the first letter went from 286 kB to 130 bytes. The first letter itself stays as large as it was, because its writer does not know yet what the reader understands
- **A device with the version before** gets what it can read. It drops everything else without a word, so nothing new is sent before it has said that it knows it
- Something that cannot be read by an older version is asked for three times at most, until the app is opened again. After an update the sum brings it
- Adding up 48,700 entries takes 0.13 s once, on a fast computer, and 4 ms after that
- **Files are as they were**: always everything, in the form every version reads

### Deleting, on two devices

What a person deletes is kept on each device that had it for 30 days. Only the fact travels, never what was in it. What another device changed in the meantime is not lost either: it is there when the entry is brought back.

**More → Devices → Deleting here stays here** is for a phone that only collects. It is always so on a device that [goes one way](#one-way):

| Deleted on | The other one | Then |
| --- | --- | --- |
| The phone | has it | Keeps it. The phone no longer shows it, and can still delete it everywhere |
| The phone | does not have it yet | Never hears that it existed |
| The computer | has it | It is deleted on the phone too |

- **The phone does not forget the entry, it only hides it.** So both still have the same, and comparing them goes on as before. Without that, the computer would send it again every time
- **Nobody can know whether a letter was read a moment ago.** If the phone is wrong about that, the computer sends the entry, and the phone learns that it has to leave it there. Tested with deletions between 0 and 1.4 seconds after writing
- **Undoing a tap is no deletion.** It goes everywhere, or a slip on the phone would stay on the computer
- An older version of the app understands all of this, but keeps nothing to bring back

### One way

Like the folders of Syncthing, each device has one of three ways, under **More → Devices**:

| | What is logged here | What is logged elsewhere |
| --- | --- | --- |
| Send and receive | Goes out | Comes here |
| Only send | Goes out | Does not come here. Trackers, tabs, cards and settings still do, or nobody could log with them |
| Only receive | Stays here, until the device may send again | Comes here |

- **The way belongs to the device, not to the pair.** The others show it, and need no setting
- **What was sent already stays on a phone that only sends**, and it still hears of changes to that. Switching to it does not clear away what came before
- **It receives the rest and throws it away**, and keeps two numbers for each entry. Without them the two would never agree that they have the same, and the computer would offer everything again. So it saves space and keeps things private, but no data on the way
- **Nobody counts on it.** It does not say that it holds the recordings and pictures of others, so they are not cleared away elsewhere because of it
- **Switching back brings everything that was left out**
- **A device that only receives cannot be sent as a file** to another one either. **More → Your data** still takes everything out of it

**Tabs on this device** chooses what it carries. For a day at a convention, one tab is enough, and sleep stays at home. It is only out of sight: the trackers are known, so `#sleep` in a note still means what it did, and the other devices keep all their tabs.

### Other networks, and the camera

- **A page opened over `http://` never gets the camera, and the browser does not ask.** The app used to say “No camera found”, which was wrong. It now says why, and **More → Permissions** shows it. This is the most likely reason if an iPhone never asked, but I could not check it on one
- **A photo of the code** works too, and needs no permission
- **Browsers hide the real address of a device** behind a name that is only understood within one Wi-Fi. That is most likely why two devices on a VPN did not find each other. Once the camera is allowed, the real address goes into the code. It can also be typed. One of the two devices is enough
- **No browser lets a page search the network**, so there is no such option. A native app can. Until then, the own relay behind `tailscale serve` is the way to stay in step from anywhere

## WebKit

- **Missing in WebKitGTK, so also in Tauri on Linux:** WebRTC, OPFS, `navigator.storage`, the share sheet, speech recognition, vibration, Temporal. The app says so, and offers another way.
- **Missing in Safari:** a QR code reader, scheduled notifications, vibration (toggling a hidden switch may give a tap on iPhones, untested), styled menus, small floating windows for pages.
- **Behaves differently:** whether a bell stops music (Safari lets the app choose), popovers were as tall as the screen, and `MediaRecorder` only writes MP4.
- **Good enough everywhere to build on:** popovers, dialogs, container queries, `light-dark()`, growing text fields, wake lock, Web Crypto with X25519, compression streams, service workers, Trusted Types.

## Speed

On a processor slowed down four times, about a cheap phone:

|                  | 8 years, 50,000 logs |
| ---------------- | -------------------- |
| Read the backup  | 2.7 s                |
| Copy it for a trial | 6 s               |
| Open the app     | 2.6 s                |
| Start a timer    | 0.1 s                |
| A day            | 0.1 s                |
| Insights         | 0.6 s                |

Without slowing down, opening takes 0.5 s. What made the difference:

- **Rows are stored in 128 packs.** IndexedDB needs 1.8 s to read 50,000 small records on a fast computer, and 0.1 s for the same in packs. A change is still written on its own at once, and joins its pack later
- **What is older than 40 days is worked out once.** Before, every tap went through all the years
- Insights look at 170 days only

A second device gets all of it in 1.3 s over a relay and in 5 s directly. Opening still grows with the data. If that matters, show the last weeks first and add the rest a moment later.

## For the real app

1. Take `src/core`: data model, merging, statistics, gate. It has no browser code, so it can move to `crates/core` of the Tauri template. The tests describe it well enough to port against.
2. Start as a web app. Go native for what the web cannot do: finding devices in the network, lock screen timers (Live Activities), scheduled reminders, a widget.
3. Keep everything synced as one kind of thing (rows with stamped fields). It made the file, the relay and the direct connection the same few lines.
4. Test on slow machines. A note lost when the app closed right after saving only showed there.
5. Test the way in, not only the way it should go. In the first published version nothing of your own could be added, because one sheet could not open another. All tests passed, since none of them had tried.

## What only you can find out

**Which way feels right.** I can only check that each works. For every question in **Lab → Compare**, use each option for a few days and rate it. The four that shape the app most: how Now is laid out, whether tapping anywhere laps, when the questions at the end come, and how insights speak.

**On an iPhone** (Safari, then added to the Home Screen):

- **More → Just talk**: get the models, record half a minute, and look at the time at the bottom of that page. Does the app survive it, or does it reload?
- **Lab → This browser → Copy results**. It fills most gaps in this document.
- Tap a running timer → **Lock screen controls**. Do they show, and does “next track” lap?
- **Devices → As a file** → AirDrop to a Mac. Does it open there without fiddling?
- **Devices → Next to each other**, with the laptop. Does iOS ask for access to the local network?
- **More → Permissions**: what does it say for the camera? Does **Ask me now** ask?
- With the VPN on: **Next to each other** → **On a VPN, or in different networks?** Does it connect after allowing the camera, and with a typed address?
- Scan a code with the normal camera app. It opens Safari, whose data is separate from the Home Screen app. Is that confusing?
- **More → Alerts → Try it in 10 seconds**, then lock the phone. Once as it is, once with “Hold the lock screen”. Does it ring?
- Is a sleep timer still right after a night with the app closed? It should be: only the start is stored.

**Decisions**

- Talk for a few days as you would to a friend. What did it miss, and what did it make up? Lines for `tests/said` are worth more than any other model.
- “Zen” is a working title. Others: Bare, Just the time, Big clock.
- Tap logs, hold asks for more, and a timer starts and stops when held. Does it ever stop by accident?
- Does a day that ends with sleep feel right after a late night, and after one without sleep?
- Is 20 % right for “about”? And should the end of a night, or a meal, start as “not exact” by itself?
- With your own Nomie backup: which patterns are not right, and is something you did for time or surveys not recognised at all?
- Is it fine that insights only look at the last 170 days?
- Should deleting win even if the same note was edited later on another device? It does now.
- Are plugins that draw themselves worth the risk? I would leave them out.
