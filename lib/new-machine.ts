// A machine the reader makes: they choose how it is built, its sizes and what it reads, and everything else
// follows from that. It is an ordinary card or transformer machine, so all the other screens can show it, train
// it and save it.

import { freshCards } from './train-show'
import { freshTokens } from './train-tokens'
import type { Block, Model, TokenModel } from './types'
import { unitOf } from './vocab'

/** how a machine can be built. A counting machine keeps no numbers: it only counts what followed what */
export const KINDS = ['counting', 'average', 'joined', 'transformer'] as const
export type Kind = (typeof KINDS)[number]

/** What can be chosen. The largest of everything together still trains in a browser while you watch. */
export const WINDOWS = [1, 2, 3, 4, 5, 6, 7, 8]
export const SIZES = [2, 4, 8, 12, 16]
export const ROUNDS = [1, 10, 50, 100, 200, 400, 1000]
export const MOST_ROUNDS = 10000
/** practice text: at most this many characters and different ones. The least is one question: the letters it reads and one more */
export const TEXT = { most: 1500, letters: 32 }
/** the seed everyone's random start is drawn from */
const SEED = 7
/** a transformer is built as the lessons' largest one: blocks that look and then think */
const BLOCKS = 2
export const headsOf = (size: number) => (size % 4 === 0 ? 4 : 2)

/** The given texts take the step of the lessons' machine, 1.5, at every size. On very repetitive text that is too
 *  big: the numbers grow without end, the sooner the longer the window. A reader may write such a text, so their
 *  own gets a smaller step, and with a longer window a smaller one still. */
export function stepOf({ kind = 'joined', window, own }: Pick<Choices, 'kind' | 'window' | 'own'>) {
  if (kind === 'transformer') return 0.01
  // one card for every letter learns with the smaller step of its lesson
  if (kind === 'average') return 0.5
  return !own ? 1.5 : window > 4 ? 0.5 : 1
}

/** `order` is the order of the cards, for a text that comes with one; `own` is a text the reader wrote;
 *  `things`, `unit` and `start` are what its letters stand for, when they are not read as letters */
export type Choices = { kind?: Kind; window: number; size: number; text: string; order?: string; own?: boolean; rounds: number } & Pick<Model, 'things' | 'unit' | 'start'>

/** the kind of machine that is made: clue cards joined in order, and answer cards of their own */
export const sameKind = (m: Model) => m.pooling === 'join' && m.answer !== null

/** the letters that get a card: space first, a new line last, the others as the text brings them */
export function alphabetOf(text: string): string {
  const seen = Array.from(new Set(text))
  const has = (ch: string) => (seen.includes(ch) ? ch : '')
  return has(' ') + seen.filter((ch) => ch !== ' ' && ch !== '\n').join('') + has('\n')
}

/** Typed text made ready to practise on, with what had to be left out, in plain words. */
export function practiceText(typed: string): { text: string; left: string[] } {
  const left: string[] = []
  // one card is for one place in the text; an emoji takes two or more
  const plain = typed.normalize('NFC').replace(/[\u{10000}-\u{10FFFF}\uD800-\uDFFF\uFE0F\u200D\p{Extended_Pictographic}]/gu, '')
  if (plain.length !== typed.normalize('NFC').length) left.push('Emoji and other special signs are left out.')
  let text = plain
    .toLowerCase()
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n[\n ]*/g, '\n')
    .replace(/[^\P{Cc}\n]/gu, '')
    .trim()
  if (text.length > TEXT.most) {
    text = text.slice(0, TEXT.most)
    left.push(`Only the first ${TEXT.most.toLocaleString('en-US')} characters are used, so that training stays quick.`)
  }
  const times = new Map<string, number>()
  for (const ch of text) times.set(ch, (times.get(ch) ?? 0) + 1)
  if (times.size > TEXT.letters) {
    const kept = new Set(Array.from(times).sort((a, b) => b[1] - a[1]).slice(0, TEXT.letters).map(([ch]) => ch))
    text = Array.from(text).filter((ch) => kept.has(ch)).join('')
    left.push(`Only the ${TEXT.letters} most used characters get a card; the others are left out.`)
  }
  return { text, left }
}

/** why this text cannot be practised on, or nothing */
export function textProblem(text: string, window: number): string | null {
  if (text.length <= window) return `Write at least ${window + 1} characters: the ${window} it reads, and the one it guesses. There are ${text.length} so far.`
  if (new Set(text).size < 2) return 'Use at least 2 different letters.'
  return null
}

/** the letters that get a card, in card order: the order that came with the text if there is one for them all.
 *  A thing keeps its card even when this text never names it */
export function cardsOf({ text, order, things }: Pick<Choices, 'text' | 'order' | 'things'>): string {
  const own = alphabetOf(text)
  const given = order && Array.from(own).every((ch) => order.includes(ch)) && (things || order.length === own.length)
  return given ? order : own
}

/** The sums behind the sizes: every number the machine will have. */
export function sizesOf({ kind = 'joined', window, size, text, order, things }: Pick<Choices, 'kind' | 'window' | 'size' | 'text' | 'order' | 'things'>) {
  const letters = cardsOf({ text, order, things }).length
  // the numbers on one answer card, and how many cards of each kind there are
  const answer = kind === 'joined' ? window * size : size
  const clueTotal = letters * size
  const answerTotal = kind === 'average' || kind === 'counting' ? 0 : letters * answer
  const placeTotal = kind === 'transformer' ? window * size : 0
  // a block holds three grids to look with, two to think with, and two rescales; one more rescale comes last
  const blockTotal = kind === 'transformer' ? BLOCKS * (3 * size * size + 2 * size * 4 * size + 4 * size) + 2 * size : 0
  const total = kind === 'counting' ? 0 : clueTotal + answerTotal + placeTotal + blockTotal
  return { letters, answer, clueTotal, answerTotal, placeTotal, blockTotal, total, questions: Math.max(0, text.length - window) }
}

/** Many rounds of a large machine: worth a word before it starts. */
export function isSlow(choices: Choices) {
  const { kind = 'joined', rounds } = choices
  const { total, letters, answer, questions } = sizesOf(choices)
  if (kind === 'transformer') return total * rounds > 2e7
  return questions * letters * answer * rounds > 1.3e9
}

/** the names of the machines made on this page */
export const madeId = (n: number) => `my-machine-${n}`
export const madeHere = (id: string) => /^my-machine-\d+$/.test(id)

/** what a sentence about the machine says it reads */
function reads({ window, unit }: Choices) {
  const { one, many } = unitOf({ unit })
  return window === 1 ? `1 ${one}` : `${window} ${many}`
}

/** a card machine: the average of one card for every letter, or the cards joined with answer cards of their own */
export function newMachine(choices: Choices, n: number): Model {
  const { kind = 'joined', window, size, text, order, rounds, things, unit, start } = choices
  const alphabet = cardsOf(choices)
  const card = (width: number) => Array.from(alphabet, () => Array.from({ length: width }, () => 0))
  const joined = kind === 'joined'
  return freshCards({
    id: madeId(n),
    name: `My machine ${n}`,
    about: `You made this one. It reads ${reads(choices)}, with ${size} numbers on every ${joined ? `clue card and ${window * size} on every answer card` : 'card'}. Its training starts from random numbers.`,
    alphabet,
    context: window,
    pooling: joined ? 'join' : 'average',
    clue: card(size),
    answer: joined ? card(window * size) : null,
    step: stepOf(choices),
    text,
    training: { rounds, seed: SEED },
    // what the letters stand for goes with them, only while the cards keep their places
    // its beginning has to fill the window, or the machine would open on stand-ins
    ...(things && alphabet === order ? { things, unit, start: start && start.length >= window ? start : text.slice(0, window) } : {}),
  }, SEED)
}

/** a transformer of the same practice. Things are read as words, letters as letters. */
export function newTransformer(choices: Choices, n: number): TokenModel {
  const { window, size, text, rounds, things, unit } = choices
  const alphabet = cardsOf(choices)
  const words = !!things && alphabet === choices.order
  const tokens = words ? wordsFor(things) : Array.from(alphabet)
  const practice = words ? Array.from(text, (ch) => tokens[alphabet.indexOf(ch)]).join(' ') : text
  const zeros = (rows: number, cols: number) => Array.from({ length: rows }, () => new Array<number>(cols).fill(0))
  const rescale = () => ({ scale: new Array<number>(size).fill(1), shift: new Array<number>(size).fill(0) })
  const block = (): Block => ({ ask: zeros(size, size), label: zeros(size, size), content: zeros(size, size), add: true, norms: [rescale(), rescale()], think: [zeros(size, 4 * size), zeros(4 * size, size)] })
  return freshTokens({
    kind: 'transformer',
    version: 1,
    id: madeId(n),
    name: `My machine ${n}`,
    about: `You made this one. It reads ${reads({ ...choices, unit: words ? unit : undefined })}, with ${size} numbers on every card. Its training starts from random numbers.`,
    start: firstWords(practice),
    training: { rounds, step: stepOf({ kind: 'transformer', window }), seed: SEED, batch: 32, method: 'adam', text: practice },
    unit: words ? 'word' : 'letter',
    tokens,
    window,
    heads: headsOf(size),
    mask: true,
    everyAsks: true,
    divide: true,
    cards: zeros(tokens.length, size),
    places: zeros(window, size),
    blocks: Array.from({ length: BLOCKS }, block),
    lastNorm: rescale(),
    answers: zeros(tokens.length, size),
  }, SEED)
}

/** a name for every thing that a word machine can read: one run of small letters, and no two the same */
function wordsFor(things: NonNullable<Model['things']>): string[] {
  const taken = new Set<string>()
  return things.map(({ name }) => {
    let word = name.toLowerCase().replace(/[^a-z]/g, '') || 'thing'
    while (taken.has(word)) word += String.fromCharCode(97 + (taken.size % 26))
    taken.add(word)
    return word
  })
}

/** the machine of these choices, of whichever family its kind belongs to */
export const makeMachine = (choices: Choices, n: number): Model | TokenModel => (choices.kind === 'transformer' ? newTransformer(choices, n) : newMachine(choices, n))

/** what a counting machine keeps: every stretch of `window` it saw, and what came after it, how often */
export function whatFollowed(text: string, window: number) {
  const seen = new Map<string, Map<string, number>>()
  for (let i = 0; i + window < text.length; i++) {
    const clue = text.slice(i, i + window)
    const next = seen.get(clue) ?? new Map<string, number>()
    next.set(text[i + window], (next.get(text[i + window]) ?? 0) + 1)
    seen.set(clue, next)
  }
  const rows = Array.from(seen, ([clue, next]) => ({ clue, next: Array.from(next).sort((a, b) => b[1] - a[1]), total: Array.from(next.values()).reduce((a, b) => a + b, 0) }))
  return rows.sort((a, b) => b.total - a.total)
}

/** what is typed first for this machine: the first word of its practice */
export function firstWords(text: string): string {
  const end = text.search(/[ \n]/)
  return end > 0 && end < 12 ? text.slice(0, end) + ' '.repeat(Number(text.includes(' '))) : text.slice(0, 8)
}
