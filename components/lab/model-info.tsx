'use client'

// What is inside the machine on screen: its sizes, under the names that bigger models use.

import { useMemo } from 'react'
import type { AnyModel } from './files'
import { engine } from '@/lib/engine'
import css from './lab.module.css'

/** How many numbers there are in a grid, or in grids inside grids. */
const count = (x: unknown): number =>
  typeof x === 'number' ? 1 : x && typeof x === 'object' ? Object.values(x).reduce((sum: number, y) => sum + count(y), 0) : 0

const many = (n: number) => n.toLocaleString('en-US')

function rows(model: AnyModel): [string, string][] {
  if ('kind' in model) {
    const { cards, places, blocks, lastNorm, answers, unit } = model
    return [
      [`${unit}s it knows (vocabulary)`, many(model.tokens.length)],
      [`${unit}s it reads at once (context window)`, many(model.window)],
      ['numbers on a card (embedding size)', many(cards[0].length)],
      ['numbers on an answer card (output embedding size)', many(answers[0].length)],
      ['heads in each look', many(model.heads)],
      ['blocks (layers)', many(blocks.length)],
      ['numbers that training can change (parameters)', many(count([cards, places, blocks, lastNorm, answers]))],
    ]
  }
  const { clue, answer, alphabet, context, text, questions, step } = model
  const out: [string, string][] = [
    ['characters it knows (vocabulary)', many(alphabet.length)],
    ['characters it reads at once (context window)', many(context)],
    ['numbers on a clue card (embedding size)', many(clue[0].length)],
    ['numbers on an answer card (output embedding size)', answer ? many(answer[0].length) : 'the clue card does both jobs'],
    ['numbers that training can change (parameters)', many(count([clue, answer]))],
  ]
  // the practice material, when the file carries it
  if (questions) out.push(['practice questions (training examples)', many(questions.length)])
  else if (text) {
    out.push(['practice text (training data)', `${many(text.length)} characters`])
    out.push(['questions cut from the text (training examples)', many(Math.max(0, text.length - context))])
  }
  out.push(['step size (learning rate)', String(step)])
  // a file may hold a text that is too short to cut one question from
  if (questions || (text && text.length > context)) {
    // one round on a copy, only to measure: the machine itself is not changed
    const { loss, right, total } = engine.trainRound(model)
    if (total) out.push(['right out of 100, on practice text', String(Math.round((100 * right) / total))], ['loss, on practice text', loss.toFixed(3)])
  }
  return out
}

export function ModelInfo({ model }: { model: AnyModel }) {
  const list = useMemo(() => rows(model), [model])
  return (
    <details className={css.info} open>
      <summary>What is inside</summary>
      <dl>
        {list.map(([name, value]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
          </div>
        ))}
        {'kind' in model && typeof model.practice === 'string' && model.practice.startsWith('/lessons/') && (
          <div>
            <dt>practice text (training data)</dt>
            <dd><a className={css.link} href={model.practice} target="_blank" rel="noreferrer">read it<span className={css.srOnly}> (opens in a new tab)</span></a></dd>
          </div>
        )}
      </dl>
    </details>
  )
}
