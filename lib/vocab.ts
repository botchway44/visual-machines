// What a card machine's cards stand for. Usually one letter each. A machine's file may instead name a thing for
// every card (a dish, say), and what one is called; its text is still kept in the letters of `alphabet`.
// Every screen asks here, so none of them needs to know which it is showing.

import type { Model } from './types'

export type Unit = { one: string; many: string }
export const LETTER: Unit = { one: 'letter', many: 'letters' }

/** "c" -> 'c', " " -> space, "\n" -> new line. For titles and labels. */
export function letterName(ch: string): string {
  if (ch === ' ') return 'space'
  if (ch === '\n') return 'new line'
  return `'${ch}'`
}

export const unitOf = (model: Pick<Model, 'unit'>): Unit => model.unit ?? LETTER

/** one for every card, in card order: the letters themselves, or the things' names */
export const tokensOf = (model: Model): string[] => model.things?.map((t) => t.name) ?? Array.from(model.alphabet)

/** the name of card j, as a sentence writes it */
export const quoted = (model: Model, j: number): string => model.things?.[j]?.name ?? letterName(model.alphabet[j])

/** what is needed to tell what a letter stands for */
export type Cards = Pick<Model, 'alphabet' | 'things'>

/** the name of the thing a letter of the text stands for, or the letter */
export const nameOf = (model: Cards, ch: string): string => model.things?.[model.alphabet.indexOf(ch)]?.name ?? ch

/** a stretch of the machine's text, as it is read by a person */
export function written(model: Cards, text: string, sign: (ch: string) => string): string {
  if (!model.things) return Array.from(text, sign).join('')
  return Array.from(text, (ch) => nameOf(model, ch)).join(', ')
}

/** whether a card machine reads anything in this text: a letter it has a card for, not only spaces */
export const reads = (model: Cards, text: string): boolean => Array.from(text).some((ch) => ch.trim() !== '' && model.alphabet.includes(ch))

/** What stands in the box before anything is typed: the file's own words, "the " for letters, or for things the
 *  first ones it practises on. A box never opens with nothing the machine reads, so failing those, its own. */
export function startOf(model: Model): string {
  const practised = model.text?.slice(0, model.context)
  const tries = [model.start, model.things ? practised : 'the ', practised]
  return tries.find((text): text is string => text !== undefined && reads(model, text)) ?? model.alphabet.trim().slice(0, model.context)
}

/** the same stretch as the Python library takes it: the letters, or the things' names apart, a - for a space */
export function asTyped(model: Cards, text: string): string {
  if (!model.things) return text
  return Array.from(text, (ch) => nameOf(model, ch).replaceAll(' ', '-')).join(' ')
}

/** the picture of every thing that has one, by name */
export const facesOf = (model: Pick<Model, 'things'>): Record<string, string> =>
  Object.fromEntries((model.things ?? []).flatMap((t) => (t.face ? [[t.name, t.face]] : [])))

/** a thing and the letter that stands for it */
export type Named = { ch: string; name: string }

/** Things typed as plain text, their names apart by spaces or commas: the letter of each one named, in order. */
export function readNames(choices: Named[], typed: string) {
  const words = Array.from(typed.matchAll(/[^\s,]+/g), (m) => ({ text: m[0].toLowerCase(), from: m.index!, to: m.index! + m[0].length }))
  // names of more words first, so that "ice cream" is not read as something called "ice"
  const names = choices.map((c) => ({ ...c, words: c.name.toLowerCase().split(' ') })).sort((a, b) => b.words.length - a.words.length)
  let letters = ''
  /** where each name read stands in the text */
  const spans: [number, number][] = []
  const unknown: string[] = []
  /** a name begun at the end of the text, and what is still to type of it */
  let partial: (Named & { from: number; rest: string }) | undefined
  for (let i = 0; i < words.length; ) {
    const found = names.find((n) => n.words.every((word, k) => words[i + k]?.text === word))
    if (found) {
      letters += found.ch
      spans.push([words[i].from, words[i + found.words.length - 1].to])
      i += found.words.length
      continue
    }
    const end = typed.slice(words[i].from).toLowerCase().replace(/\s+/g, ' ')
    const going = choices.find((c) => c.name.toLowerCase().startsWith(end))
    if (going) {
      partial = { ...going, from: words[i].from, rest: going.name.slice(end.length) }
      break
    }
    unknown.push(words[i++].text)
  }
  return { letters, spans, unknown, partial }
}

/** The text for these letters. What was typed stays as it is when the letters only go on from what it says. */
export function followNames(choices: Named[], typed: string, letters: string): string {
  const read = readNames(choices, typed)
  const goesOn = letters.startsWith(read.letters)
  const kept = goesOn ? typed.slice(0, read.partial?.from).replace(/[\s,]+$/, '') : ''
  const more = goesOn ? letters.slice(read.letters.length) : letters
  return [kept, ...Array.from(more, (ch) => choices.find((c) => c.ch === ch)?.name ?? ch)].filter(Boolean).join(', ')
}

/** what a sentence of the walk-through may say for the unit */
export function unitValues(model: Model) {
  const { one, many } = unitOf(model)
  const capital = (word: string) => word[0].toUpperCase() + word.slice(1)
  return { unit: one, units: many, Unit: capital(one), Units: capital(many) }
}
