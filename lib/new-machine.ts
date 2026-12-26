// A machine the reader makes: they choose its sizes and what it reads, and everything else follows from that.
// It is an ordinary card machine, so all the other screens can show it, train it and save it.

import { freshCards } from './train-show'
import type { Model } from './types'

/** What can be chosen. The largest of everything together still trains in a browser while you watch. */
export const WINDOWS = [1, 2, 3, 4, 5, 6, 7, 8]
export const SIZES = [2, 4, 8, 12, 16]
export const ROUNDS = [1, 10, 50, 100, 200, 400, 1000]
export const MOST_ROUNDS = 10000
/** practice text: at most this many characters and different ones. The least is one question: the letters it reads and one more */
export const TEXT = { most: 1500, letters: 32 }
/** the seed everyone's random start is drawn from */
const SEED = 7
/** The given texts take the step of the lessons' machine, 1.5, at every size. On very repetitive text that is too
 *  big: the numbers grow without end, the sooner the longer the window. A reader may write such a text, so their
 *  own gets a smaller step, and with a longer window a smaller one still. */
export const stepOf = ({ window, own }: Pick<Choices, 'window' | 'own'>) => (!own ? 1.5 : window > 4 ? 0.5 : 1)

/** `order` is the order of the cards, for a text that comes with one; `own` is a text the reader wrote */
export type Choices = { window: number; size: number; text: string; order?: string; own?: boolean; rounds: number }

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

/** The sums behind the sizes: every number the machine will have. */
export function sizesOf({ window, size, text }: Pick<Choices, 'window' | 'size' | 'text'>) {
  const letters = alphabetOf(text).length
  const answer = window * size
  return { letters, answer, clueTotal: letters * size, answerTotal: letters * answer, total: letters * (size + answer), questions: Math.max(0, text.length - window) }
}

/** Many rounds of a large machine: worth a word before it starts. */
export function isSlow({ window, size, text, rounds }: Choices) {
  const { letters, answer, questions } = sizesOf({ window, size, text })
  return questions * letters * answer * rounds > 1.3e9
}

/** the names of the machines made on this page */
export const madeId = (n: number) => `my-machine-${n}`
export const madeHere = (id: string) => /^my-machine-\d+$/.test(id)

export function newMachine({ window, size, text, order, own: written, rounds }: Choices, n: number): Model {
  const own = alphabetOf(text)
  const alphabet = order && order.length === own.length && Array.from(own).every((ch) => order.includes(ch)) ? order : own
  const card = (width: number) => Array.from(alphabet, () => Array.from({ length: width }, () => 0))
  const letters = window === 1 ? '1 letter' : `${window} letters`
  return freshCards({
    id: madeId(n),
    name: `My machine ${n}`,
    about: `You made this one. It reads ${letters}, with ${size} numbers on every clue card and ${window * size} on every answer card. Its training starts from random numbers.`,
    alphabet,
    context: window,
    pooling: 'join',
    clue: card(size),
    answer: card(window * size),
    step: stepOf({ window, own: written }),
    text,
    training: { rounds, seed: SEED },
  }, SEED)
}

/** what is typed first for this machine: the first word of its practice */
export function firstWords(text: string): string {
  const end = text.search(/[ \n]/)
  return end > 0 && end < 12 ? text.slice(0, end) + ' '.repeat(Number(text.includes(' '))) : text.slice(0, 8)
}
