// The lessons are not part of the code. Each is a JSON file in public/lessons holding its machines, their
// weights and their practice text; index.json says which files there are. Nothing here names a lesson.

import type { Model, TokenModel } from './types'
import type { Wording } from './wording'

export type Listed = { id: string; name: string; line: string }

/** a lesson as the menus show it */
export type Lesson = { lesson: string; href: string | null; attention: boolean; machines: Listed[] }

type Extra = {
  /** one line for the menus */
  line: string
  /** why some letters have no card, when the usual reason is not the true one */
  unused?: string
}
export type CardMachine = Model & Extra
export type TokenMachine = TokenModel & Extra

export type Series = { name: string; href: string }
/** a text to practise on, for a machine the reader makes: written out, or the text of one of the machines */
export type PracticeText = {
  name: string
  text: string
  /** the order of that machine's cards */
  order?: string
  /** what the letters stand for, when they are not read as letters */
  things?: Model['things']
  unit?: Model['unit']
  start?: string
}
export type Index = { series?: Series; start: string; /** the machine the page opens on, when not `start`: of either family */ opens?: string; startAttention?: string; /** machines offered beside "Start a new training" */ starters?: string[]; practice?: { name: string; text?: string; machine?: string }[]; lessons: string[] }
export type LessonFile = {
  lesson: string
  article?: string
  /** settings every machine of the lesson has in common, so they are written once */
  shared?: Partial<Model>
  /** titles and sentences for every machine of the lesson; a machine's own "wording" wins */
  wording?: Wording
  machines: (CardMachine | TokenMachine)[]
}

export type Library = {
  lessons: Lesson[]
  /** where the lessons are taught */
  series?: Series
  cards: CardMachine[]
  tokens: TokenMachine[]
  practice: PracticeText[]
  /** machines made for play, offered beside "Start a new training" */
  starters: CardMachine[]
  /** the card machine the card screens begin with, and new machines are built like */
  start: CardMachine
  /** the machine on screen when the page is opened with no other asked for */
  opens: string
}

const isToken = (m: CardMachine | TokenMachine): m is TokenMachine => 'kind' in m && m.kind === 'transformer'

/** `read` fetches one file of the lessons folder, so that the page and the tests can share this. */
export async function loadLibrary(read: (file: string) => Promise<unknown>): Promise<Library> {
  const index = (await read('index.json')) as Index
  const files = (await Promise.all(index.lessons.map(read))) as LessonFile[]
  const cards: CardMachine[] = []
  const tokens: TokenMachine[] = []
  const seen = new Set<string>()
  const lessons = files.map((file) => {
    const machines = file.machines.map((written) => {
      const machine = { ...file.shared, ...written } as CardMachine | TokenMachine
      if (file.wording) machine.wording = { ...file.wording, ...machine.wording }
      if (seen.has(machine.id)) throw new Error(`Two machines are called “${machine.id}”.`)
      seen.add(machine.id)
      if (isToken(machine)) tokens.push(machine)
      else cards.push(machine)
      return machine
    })
    return {
      lesson: file.lesson,
      href: file.article ?? null,
      attention: machines.some(isToken),
      machines: machines.map(({ id, name, line }) => ({ id, name, line })),
    }
  })
  const start = cards.find((m) => m.id === index.start)
  if (!start) throw new Error(`The first machine, “${index.start}”, is not in any lesson.`)
  // the attention side opens on the first of this list
  tokens.sort((a, b) => Number(b.id === index.startAttention) - Number(a.id === index.startAttention))
  const practice = (index.practice ?? []).map(({ name, text, machine }) => {
    const from = cards.find((m) => m.id === machine)
    const found = text ?? from?.text
    if (!found) throw new Error(`The practice text “${name}” is not there.`)
    return { name, text: found, order: from?.alphabet, things: from?.things, unit: from?.unit, start: from?.start }
  })
  const starters = (index.starters ?? []).map((id) => {
    const found = cards.find((m) => m.id === id)
    if (!found) throw new Error(`The machine to play with, “${id}”, is not in any lesson.`)
    return found
  })
  const opens = index.opens ?? start.id
  if (!seen.has(opens)) throw new Error(`The machine to open on, “${opens}”, is not in any lesson.`)
  return { lessons, series: index.series, cards, tokens, practice, starters, start, opens }
}
