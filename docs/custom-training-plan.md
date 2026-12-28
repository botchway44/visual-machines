# Start a new training: the plan

A learner makes a small machine, chooses what it reads, and watches it learn from random numbers.

## What they see

1. **The way in.** A **Start a new training** button beside **Watch it train** under the guesses, and the same at the top of the machine list. It is there whichever machine is on screen.
2. **One screen with four choices.** It says first that the machine is built like Sankofa-8, the card machine of the series, with a link to its article. A small drawing and the sums follow every choice at once.
3. **Watch it train.** **Start training** opens the training walk-through that is already there, at round 1, from random weights. **Jump to the end** is in sight above every step, until the last round.
4. **Afterwards.** The machine is on the first screen like any other, trained up to the round it was left at: type into it, look inside, change its weights, download it. It stays in the machine list, trained, until the page is closed. Looking again at an earlier round does not undo a later one. Opening **Start a new training** again shows the last choices.

The arrow at the top goes back with nothing changed.

## The choices and their limits

| Choice | Offered | Said in one sentence |
| --- | --- | --- |
| Letters it reads (context window) | 1 to 8 | It reads the last 4 letters to guess the next one. |
| Numbers on a clue card | 2, 4, 8, 12, 16 | Every letter it knows gets one clue card with 8 numbers on it. |
| What it practises on | the short story of the lessons, the Christmas messages, counting, or their own text | It has 24 different letters, so the machine gets 24 clue cards and 24 answer cards. |
| Rounds | 50, 100, 200, 400, 1,000 | In one round it reads all its practice, then changes every number a little. |

- The size of the **answer card** is not a choice. The clue cards are put side by side, so it is window × numbers on a clue card: 4 × 8 = 32.
- The sum of **all numbers** is written out: 24 × 8 = 192, 24 × 32 = 768, 192 + 768 = 960.
- **Their own text** is one character more than it reads, up to 1,500, with at most 32 different ones. Capitals become small letters and emoji are left out. The screen says what was left out. The text stays in the browser.
- With these limits the largest machine (8 letters, 16 numbers, a full text) works out 1,000 rounds in about a minute or less, and one round at once.
- **The step size** is that of Sankofa-8 (1.5) for all the given texts, at every size. The learner's own text takes 1 with up to 4 letters, and 0.5 above that. With very repetitive text 1.5 made the numbers grow without end, even at Sankofa-8's own sizes. The screen says when the step is smaller.
- The screen says that these are **tiny teaching models**, not real ones.

## Is it really Sankofa-8?

Yes: a clue card and an answer card for every letter, the clue cards joined in order, scores, shares. Only the sizes, the text, the rounds and, for their own text, the step differ. With 4 letters, 8 numbers, the short story and 400 rounds, it is Sankofa-8 itself, from the same random start. A test holds it to that.

## What is reused

- The card machine's engine, its random start, the training worker and the whole training walk-through. Only leaving the walk-through is new: a machine made here keeps what it learned.
- The first screen, the walk-through, the weights panel, download and the machine list.
- The practice texts are data: `public/lessons/index.json` lists them. The code names no lesson and no machine.

New: `lib/new-machine.ts` (the sums, the limits, the machine), `components/lab/new-training.tsx` (the screen), and the wiring in `components/lab/index.tsx`.

Two small changes on the way: in the training walk-through the loss lines are short (“Loss for this question: 0.61 → 0.58”), and in the score step an answer card with more than 32 numbers gets columns wide enough to read.

## How it is tested

- For every window, card size and text: the sizes said are the sizes made, and the machine passes the same check as an uploaded file.
- The usual choices give Sankofa-8's own random start.
- Small, usual and largest machines, also on very repetitive text, learn and never run away.
- For sizes that are not the usual ones, the numbers the walk-through shows are the engine's own.
- Cleaning of the learner's text.
- By hand in a browser: the whole flow at desktop and phone width, light and dark.
