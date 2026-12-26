// Which machine belongs to which article, in the order of the series. The machine ids are the ids of the
// presets. `article` is the end of the article's address on ebotwe.dev (see articles.ts).

export type Lesson = {
  lesson: string
  article: string
  /** an attention or transformer machine, hidden until its article is out */
  attention?: boolean
  machines: { id: string; name: string; line: string }[]
}

/** what the screen gets: released lessons only, with a link when the article is there */
export type Released = Omit<Lesson, 'article'> & { href: string | null }

export const lessons: Lesson[] = [
  { lesson: 'A tiny neural net', article: 'a-tiny-neural-net', machines: [{ id: 'stage2-cards', name: 'Stage 2: random cards', line: 'One random card with 2 numbers for every letter, not trained.' }] },
  { lesson: 'Changing the numbers', article: 'changing-the-numbers', machines: [{ id: 'one-card-2', name: 'One card, 2 numbers', line: 'One card for each letter, after 400 rounds.' }] },
  {
    lesson: 'More text, or two cards?',
    article: 'more-text-or-two-cards',
    machines: [
      { id: 'two-cards-2-start', name: 'Two cards, untrained', line: 'A clue card and an answer card, still random.' },
      { id: 'two-cards-2', name: 'Two cards, 2 numbers', line: 'The same, after 400 rounds.' },
    ],
  },
  {
    lesson: 'Keep the order',
    article: 'keep-the-order',
    machines: [
      { id: 'final-2', name: 'Joined, 2 numbers', line: 'The four clue cards side by side, so the order is kept.' },
      { id: 'final-8-start', name: 'Final, before training', line: '8 numbers on a card, random. Train it yourself.' },
      { id: 'final-8', name: 'Sankofa-8', line: 'The best card machine, after 400 rounds.' },
    ],
  },
  { lesson: 'Worksheet: one card, two questions', article: 'worksheet-one-card', machines: [{ id: 'worksheet-one-card', name: 'Worksheet: one card', line: 'The starting cards of the hand-worked example.' }] },
  { lesson: 'Worksheet: two cards, two questions', article: 'worksheet-two-cards', machines: [{ id: 'worksheet-two-cards', name: 'Worksheet: two cards', line: 'The starting cards, with a second card for every letter.' }] },
  { lesson: 'Ask, label, content', article: 'ask-label-content', attention: true, machines: [{ id: 'attention-by-hand', name: 'Attention by hand', line: 'Three small grids, small enough to follow every number.' }] },
  { lesson: 'Give every place a card', article: 'give-every-place-a-card', attention: true, machines: [{ id: 'attention-who-chased', name: 'Who chased whom', line: 'Attention with place cards, reading words.' }] },
  { lesson: 'Look more than once', article: 'look-more-than-once', attention: true, machines: [{ id: 'attention-four-heads', name: 'Four heads', line: 'Four small looks side by side, reading letters.' }] },
  { lesson: 'Write one word at a time', article: 'write-one-word-at-a-time', attention: true, machines: [{ id: 'transformer-write', name: 'The transformer that writes', line: 'The full machine, two blocks, writing letter by letter.' }] },
  { lesson: 'From guessing to answering', article: 'from-guessing-to-answering', attention: true, machines: [{ id: 'transformer-answer', name: 'The transformer that answers', line: 'It reads a short story and answers a question.' }] },
]
