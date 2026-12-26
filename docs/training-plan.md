# Watching a machine train

Pick a machine, say how many rounds, and watch it learn: how wrong it is, what it writes, and every
weight before and after. Every machine is described by its lesson JSON; a new one needs no code.

## What a reader sees
1. **Start**: from fresh random weights, or from the machine as it is.
2. **Rounds**: type a number (the lesson suggests one). Train, pause, or take one round.
3. **Progress**: loss and right guesses round by round, and what it writes from its start text.
4. **Weights**: each table as numbers, as they are now or as the change since the start. Tap a number to see
   `new = old − step × blame` for the last round.

Downloaded models (GPT-2 and the like) are not trained here: too big for a browser.

## In the lesson JSON
- card machines: `text` (or `questions`), `step`, and `training: { rounds, seed }`
- transformers: `training: { rounds, seed, step, batch, method, text, lines or make, then, test, note }`. `method` is `plain` or `adam`. `then` holds later stages; `make` names practice built by `lib/course-practice.ts` the way the course's Python builds it. Random starts are Python's own (`lib/py-random.ts`), checked by `training/course_check.py`.
  In a line, `|` marks where the guessing starts. `note` says in plain words how this practice differs from the lesson.

## Order of building
1. **Card machines** (they already have `trainRound` in `lib/engine.ts`, checked against the course's Python).
2. **One small transformer** (lesson 10): write the passing back of blame in `lib/tokens.ts`, run it in a worker,
   and check it number by number against the course's Python.
3. **The other transformers**: lessons 07–11 need their practice text added to their JSON; then 12 and 13.

## Things to watch
- The app trains by plain gradient steps. The Christmas and write-and-answer machines were trained with Adam
  outside the app, so retraining them here needs Adam too (step 2), or they will end up weaker.
- A round of a big practice text takes a while: rounds run in small bursts so the page stays usable.
