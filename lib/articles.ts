// The articles the machines come from live on ebotwe.dev. A machine links to its article once that
// article is published: add the name here when it is.

import { lessons, type Released } from './lessons'

export const PORTFOLIO = 'https://ebotwe.dev'

const PUBLISHED = new Set(['a-tiny-neural-net', 'changing-the-numbers', 'more-text-or-two-cards', 'keep-the-order'])

export const released = (): Released[] =>
  lessons.map(({ article, ...lesson }) => ({
    ...lesson,
    href: PUBLISHED.has(article) ? `${PORTFOLIO}/writing/llm-from-scratch-${article}` : null,
  }))
