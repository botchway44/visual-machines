// Ready-made models. The weights in presets/weights.json were made by running the article's Python
// code with seed 42 (python3 scripts/check-python.py --write), rounded to 6 decimals.

import type { Model } from './types'
import data from './presets/weights.json'

const alphabet = ' thecasonlidgrm.bfpuvwy\n'
const sheet = 'the cd'
const questions = [
  { clue: 'the ', answer: 'c' },
  { clue: 'he d', answer: 't' },
]

type Id = keyof typeof data.weights

function preset(id: Id, rest: Omit<Model, 'id' | 'clue' | 'answer' | 'context'>): Model {
  const { clue, answer } = data.weights[id] as { clue: number[][]; answer: number[][] | null }
  return { id, context: 4, clue, answer, ...rest }
}

const full = { alphabet, text: data.text }

export const presets: Model[] = [
  preset('final-8', {
    ...full, name: 'Sankofa-8',
    about: 'Every letter has a clue card and an answer card, the four clue cards are joined, and it practised for 400 rounds.',
    pooling: 'join', step: 1.5,
  }),
  preset('final-8-start', {
    ...full, name: 'Final, before training',
    about: 'The 8-number machine with random cards, ready for you to train it.',
    pooling: 'join', step: 1.5,
  }),
  preset('final-2', {
    ...full, name: 'Joined, 2 numbers',
    about: 'The joined machine with only 2 numbers on every clue card, after 400 rounds.',
    pooling: 'join', step: 1.5,
  }),
  preset('two-cards-2', {
    ...full, name: 'Two cards, 2 numbers',
    about: 'A clue card and an answer card for every letter, the clue cards are averaged, after 400 rounds.',
    pooling: 'average', step: 1.5,
  }),
  preset('two-cards-2-start', {
    ...full, name: 'Two cards, untrained',
    about: 'Random clue cards and answer cards with 2 numbers each.',
    pooling: 'average', step: 1.5,
  }),
  preset('one-card-2', {
    ...full, name: 'One card, 2 numbers',
    about: 'Every letter has one card for both jobs, the clue cards are averaged, after 400 rounds.',
    pooling: 'average', step: 1.5,
  }),
  preset('stage2-cards', {
    ...full, name: 'Stage 2: random cards',
    about: 'The first small network: one random card with 2 numbers for every letter, not trained yet.',
    pooling: 'average', step: 0.5,
  }),
  preset('worksheet-one-card', {
    name: 'Worksheet: one card',
    about: 'The starting cards of the hand-worked example with two questions and one card for every letter.',
    alphabet: sheet, pooling: 'average', step: 1.5, questions,
  }),
  preset('worksheet-two-cards', {
    name: 'Worksheet: two cards',
    about: 'The starting cards of the hand-worked example with two questions and two cards for every letter.',
    alphabet: sheet, pooling: 'average', step: 1.5, questions,
  }),
]
