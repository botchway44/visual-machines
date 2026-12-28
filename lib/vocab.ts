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

/** a stretch of the machine's text, as it is read by a person */
export function written(model: Model, text: string, sign: (ch: string) => string): string {
  const things = model.things
  if (!things) return Array.from(text, sign).join('')
  return Array.from(text, (ch) => things[model.alphabet.indexOf(ch)]?.name ?? ch).join(', ')
}

/** the same stretch as the Python library takes it: the letters, or the things' names apart, a - for a space */
export function asTyped(model: Model, text: string): string {
  const things = model.things
  if (!things) return text
  return Array.from(text, (ch) => things[model.alphabet.indexOf(ch)]?.name.replaceAll(' ', '-') ?? ch).join(' ')
}

/** the picture of every thing that has one, by name */
export const facesOf = (model: Pick<Model, 'things'>): Record<string, string> =>
  Object.fromEntries((model.things ?? []).flatMap((t) => (t.face ? [[t.name, t.face]] : [])))

/** what a sentence of the walk-through may say for the unit */
export function unitValues(model: Model) {
  const { one, many } = unitOf(model)
  const capital = (word: string) => word[0].toUpperCase() + word.slice(1)
  return { unit: one, units: many, Unit: capital(one), Units: capital(many) }
}
