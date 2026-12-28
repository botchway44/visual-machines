// The shapes shared by the sums and the screens. Change them together.

import type { Wording } from './wording'

/** A set of weights. Anything in this shape can be loaded, typed in or pasted as JSON. */
export type Model = {
  id: string
  name: string
  about: string // one plain sentence
  alphabet: string // one character per card, in card order
  context: number // how many letters the clue has
  pooling: 'average' | 'join' // how the clue cards become the pool
  clue: number[][] // [letters][size]
  answer: number[][] | null // [letters][pool width]; null = one card does both jobs
  step: number // step size used when training
  /** what the training room suggests: how many rounds, and the seed of its fresh random weights */
  training?: { rounds?: number; seed?: number }
  text?: string // practice text, needed for training and for the counting table
  /** Fixed practice pairs (the two-question worksheets). Training uses these instead of `text` when present. */
  questions?: { clue: string; answer: string }[]
  /** its own titles and sentences, in place of the ones in lib/wording/cards.json */
  wording?: Wording
  /** what each card stands for, when it is not a letter: one for every card, in card order (lib/vocab.ts) */
  things?: { name: string; face?: string }[]
  /** what is typed when the machine is first shown, when 'the ' means nothing to it */
  start?: string
  /** what one card stands for is called, such as dish and dishes */
  unit?: { one: string; many: string }
  /** that the walk-through can show Python giving the same numbers. `fresh`: training on screen starts from the
   *  library's own random cards, and the Python is written from this file. Otherwise `make` is the lines that make
   *  the machine (and a text's questions), and `ready` brings it to what is on screen. */
  python?: { make?: string; ready?: string; fresh?: boolean }
}

export type Value = { label: string; value: number }

/** One line of the calculation. The debugger walks a tree of these. */
export type Step = {
  id: string // stable and unique inside one trace, e.g. "score/c/3"
  phase: 'ids' | 'cards' | 'look' | 'think' | 'pool' | 'scores' | 'shares' | 'guess' | 'loss' | 'blame' | 'update'
  title: string // plain words, e.g. "Score of 'c'"
  explain: string // one or two short plain sentences
  formula?: string // KaTeX, symbols only
  numbers?: string // KaTeX, the same formula with the numbers put in
  result?: Value[]
  letter?: number // the letter this step is about, to highlight it
  /** Which numbers this step reads or writes, so the screen can light them up. */
  refs?: { table: 'clue' | 'answer' | 'pool' | 'score' | 'share' | 'blame'; row?: number; cols?: number[] }[]
  children?: Step[] // "step into" goes here
  /** A name of its own in the debugger's row of phases, when one phase happens more than once ("Look 2"). */
  chip?: string
}

export type Forward = {
  ids: number[]
  pool: number[]
  scores: number[]
  shares: number[]
  guess: number // letter index with the biggest share
}

export type Engine = {
  /** Fast path, no explanations. Uses the last `context` letters. Shorter input: average pooling divides by the
   *  number typed; join pooling pads with spaces on the left (the screen shows the padding as filler). */
  forward(model: Model, clue: string): Forward
  /** The full explained trace. With `answer` it also includes loss, blame and one update. */
  trace(model: Model, clue: string, answer?: string): Step[]
  /** One round over model.text: returns a new model and the average loss before the change. */
  trainRound(model: Model): { model: Model; loss: number; right: number; total: number }
  /** null when the JSON is a valid Model, else a plain-words reason. */
  validate(json: unknown): string | null
}

/** The second kind of machine: tokens (letters or words) look at each other. One block of looking is the
 *  Stage 5 attention machine; blocks with adding, rescaling and a think step are the Stage 6 transformer.
 *  This is exactly the JSON a lesson file holds for such a machine. */
export type TokenModel = {
  kind: 'transformer'
  version: 1
  id: string
  name: string
  about: string // one plain sentence
  start: string // text to begin with
  /** what the training room practises on, and how */
  training?: Training
  /** where the sentences it practised on can be read */
  practice?: string
  unit: 'letter' | 'word'
  tokens: string[] // one for every card, in card order
  window: number // how many tokens it reads
  heads: number // the lists are cut into this many pieces
  mask: boolean // no token may look at a later one
  everyAsks: boolean // the machine learned with every token asking, so all rows of looks mean something
  divide: boolean // look scores are divided by the square root of the size of a head
  cards: number[][] // [tokens][size]
  places: number[][] | null // [window][size], added to the card
  blocks: Block[]
  lastNorm: Norm | null
  answers: number[][] // [tokens][size]
  /** its own titles and sentences, in place of the ones in lib/wording/tokens.json */
  wording?: Wording
}
/** practice too long to write out, made by lib/course-practice.ts the way the course's Python makes it */
export type Made = { what: string; count?: number; seed?: number; groups?: string[][] }
/** what is read while training: exactly one of the three */
export type Pieces = {
  /** one long text: each piece is `window` tokens from a random place, and every place guesses the next one */
  text?: string
  /** separate pieces. Every place guesses the next token; "|" starts the guessing later. A machine where only the
   *  last token asks guesses the last token of the line. */
  lines?: string[]
  make?: Made
}
/** One stage of practice. It begins with Adam's memory empty and the picking of pieces started again. */
export type Stage = Pieces & {
  name?: string // a few plain words
  rounds: number
  step: number
  /** every so many rounds, begin again as at the start of a stage, with the next seed */
  part?: number
  /** added to the seed for the picking of pieces in this stage */
  seed?: number
}
/** One round is one change of every weight, after reading `batch` pieces of practice. The fields of the first
 *  stage are here; `then` holds the stages after it. `rounds` of the first stage is what the room suggests when
 *  there is only one. */
export type Training = Stage & {
  seed: number // for its random start, and for which pieces each round reads
  batch: number
  /** "plain": new = old - step × blame. "adam": every number's blame is first evened out by its own history. */
  method: 'plain' | 'adam'
  then?: Stage[]
  /** the random start of every grid is within plus and minus this (0.3 when not given) */
  grids?: number
  /** pieces that are never practised: how often the last guess of each is right */
  test?: (Pieces & { name: string })[]
  /** plain words about this practice, such as how it differs from the lesson */
  note?: string
}
export type Norm = { scale: number[]; shift: number[] }
export type Block = {
  ask: number[][] // [size][size]
  label: number[][]
  content: number[][]
  add: boolean // the result is added to what came in, instead of replacing it
  norms: Norm[] | null // rescale before looking, and before thinking
  think: number[][][] | null // [size][hidden] and [hidden][size]
}
