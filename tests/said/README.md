# Notes as people say them

Most are made up, and written the way speech recognition hands them over: fillers, corrections, little punctuation, other people's coffees, plans that never happened.

| File                                      | Notes | For                                                                                          |
| ----------------------------------------- | ----- | -------------------------------------------------------------------------------------------- |
| `held-out`                                | 45    | Measuring only. Written before any of the rules in `src/core/sort.ts`                         |
| `strangers-fresh`                         | 80    | Measuring only. Drawn by chance after the rules were done, labelled before they ran on it     |
| `practice`                                | 40    | Working on the rules                                                                         |
| `strangers-doing`, `strangers-words`      | 160   | Working on the rules. The second has words such as “coffee” in sentences that mostly are not about having one |
| `own`, `own-too`                          | 55    | Trackers of one's own, from `own.ts`. The words for them are in no list, so this is for the models. `own-too` was written after choosing them |
| `going`                                   | 52    | What goes on for days, such as “I'm ill”. For working on the rules in `src/core/going.ts`     |
| `going-held-out`                          | 41    | The same, for measuring only. Written before the rules                                       |

Do not look at what fails in the first two, or in `going-held-out`, to fix it, or they stop saying anything.

The sentences of strangers are from [Tatoeba](https://tatoeba.org), under [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/). The number above each leads to its author: `https://tatoeba.org/sentences/show/<number>`. The labels were added here.

`npm test` fails if fewer are found than now. To see the numbers, and with `SHOW` what went wrong:

```bash
SHOW=practice npx vitest run --config tests/bench/vitest.config.ts --root . --disable-console-intercept -t before
```

`-t models` measures with models, after `npm run models`.

One block for each note: the words, then what should be found in them.

| Line                   | Means                                                                              |
| ---------------------- | ---------------------------------------------------------------------------------- |
| `= coffee 2`           | This tracker with this value. `mood 4\|5`: either is fine                           |
| `= sleep 7h @23:30`    | With a time: when a stretch began, or when something happened, give or take an hour |
| `= workout ?`          | It happened, but nobody said how long or how much                                  |
| `~ cheese`             | Fine either way, whatever the value. Not counted                                   |
| `! call mom`           | Something to do, containing these words                                            |

In the last two, `going visitors mum` says what goes on already, and each find is a line: `+ travel 16..18 chicago` for the days in June and whom or where, `start` for from today on, `end`, and `?` for what should be asked about.

It is always a Monday, 21:50, unless the block starts with `at 08:10`. The trackers are those of `tests/unit/made-up.ts`.
