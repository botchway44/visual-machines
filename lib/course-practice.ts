// The practice that is too long to write out in a lesson file, made the way the course's Python makes it, with the
// same random numbers. Lesson 11: transformer_answer.py. Lesson 12: training/write_and_answer.py.
// Lesson 13: training/christmas.py.

import { pyRandom } from './py-random'
import type { Made } from './types'

/** itertools.permutations: every way to take `take` of the list, in order */
const orders = <T>(list: T[], take: number): T[][] =>
  take === 0 ? [[]] : list.flatMap((first, i) => orders([...list.slice(0, i), ...list.slice(i + 1)], take - 1).map((rest) => [first, ...rest]))

const NAMES = ['sam', 'ann', 'tom']
const PETS = ['cat', 'dog', 'hen', 'pig', 'rat', 'ant']

// ---------- lesson 11: three owners, three pets ----------

type Asked = { six: string; who: string; pet: string }

/** 540 whole stories to practise (1,620 questions) and 180 new ones (540 questions) */
function answerQuestions() {
  const stories = pyRandom(1).shuffle(
    orders(NAMES, 3).flatMap((owners) =>
      orders(PETS, 3).map((pets) => {
        const six = owners.map((owner, i) => `${owner} ${pets[i]}`).join(' ')
        return NAMES.map((who): Asked => ({ six, who, pet: pets[owners.indexOf(who)] }))
      })
    )
  )
  const r = pyRandom(2)
  return { practised: r.shuffle(stories.slice(0, 540).flat()), fresh: r.shuffle(stories.slice(540).flat()) }
}

// "|" marks where guessing starts
const plain = (q: Asked, has: boolean) => `${q.six} . | ${q.who} ${has ? 'has ' : ''}${q.pet} .`
const continued = (q: Asked) => `${q.six} . ${q.who} has | ${q.pet}`
const question = (q: Asked) => `${q.six} . ${q.who} ? | ${q.pet}`

// ---------- lesson 12: two owners, two pets ----------

const ACTIONS = [['sat', 'on'], ['ran', 'to']].flatMap(([did, at]) => ['mat', 'bed', 'box'].map((place) => `${did} ${at} the ${place}`))
type Story = [string, string][]

function writingStories() {
  const stories = pyRandom(1).shuffle(
    orders(NAMES, 2).flatMap((o) => orders(PETS, 2).map((p): Story => [[o[0], p[0]], [o[1], p[1]]]))
  )
  return { practised: stories.slice(0, 140), fresh: stories.slice(140) }
}

const has = ([owner, pet]: [string, string]) => `${owner} has a ${pet} .`
const told = (story: Story) => `${has(story[0])} ${has(story[1])}`

/** something to read: two facts and more about one of the pets, or things pets do */
function sentences(count: number, seed: number) {
  const r = pyRandom(seed)
  const { practised } = writingStories()
  return Array.from({ length: count }, () => {
    if (r.random() < 0.15)
      return [0, 1].map(() => {
        const pet = r.choice(PETS)
        return `the ${pet} ${r.choice(ACTIONS)} .`
      }).join(' ')
    const story = r.choice(practised)
    const one = r.choice(story)
    const more = r.random() < 0.8 ? has(one) : `the ${one[1]} ${r.choice(ACTIONS)} .`
    return `${told(story)} ${more}`
  })
}

const bothQuestions = (stories: Story[]) => stories.flatMap((s) => s.map(([owner, pet]) => `${told(s)} ${owner} ? ${pet} .`))

// ---------- lesson 13: greeting cards ----------

/** cards of one or more messages, cut to the 17 words that 16 can read and guess from */
function cards(groups: string[][], count: number, seed: number, window: number) {
  const r = pyRandom(seed)
  return Array.from({ length: count }, () => {
    const words: string[] = []
    while (words.length <= window) words.push(...`${r.choice(r.choice(groups))} .`.split(' '))
    return words.slice(0, window + 1).join(' ')
  })
}

// ---------- by name ----------

/** The lines a "make" block stands for. Says in plain words what is wrong with it. */
export function courseLines(made: Made, window: number): string[] {
  const count = (most: number) => {
    const n = made.count
    if (n === undefined || !Number.isInteger(n) || n < 1 || n > most) throw new Error(`"make.count" must be a whole number from 1 to ${most}.`)
    return n
  }
  switch (made.what) {
    case 'pet-sentences':
      return answerQuestions().practised.map((q, i) => plain(q, i % 2 === 1))
    case 'pet-questions':
      return answerQuestions().practised.slice(0, count(1620)).map(question)
    case 'pet-new-continued':
      return answerQuestions().fresh.map(continued)
    case 'pet-new-questions':
      return answerQuestions().fresh.map(question)
    case 'story-sentences':
      return sentences(count(20000), Number(made.seed))
    case 'story-questions': {
      // every question 8 times, with as many sentences mixed in
      const asked = bothQuestions(writingStories().practised)
      const all = Array.from({ length: 8 }, () => asked).flat()
      return all.concat(sentences(all.length, Number(made.seed)))
    }
    case 'story-new-questions':
      // asked like the course's test: stop after the question mark
      return writingStories().fresh.flatMap((s) => s.map(([owner, pet]) => `${told(s)} ${owner} ? | ${pet}`))
    case 'cards': {
      const groups = made.groups
      if (!Array.isArray(groups) || !groups.length || !groups.every((g) => Array.isArray(g) && g.length && g.every((m) => typeof m === 'string' && m)))
        throw new Error('"make.groups" must be a list of lists of messages.')
      return cards(groups, count(20000), Number(made.seed), window)
    }
    default:
      throw new Error(`This page does not know the practice "${made.what}".`)
  }
}
