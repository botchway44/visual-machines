// What each page of the story shows: the guess first, then the learning. The words come from the story, and
// the learning's sums are the ones the lab's training walk-through shows.

import Link from 'next/link'
import { useState, type ReactNode } from 'react'
import { type guess, type PageKey, type Story, type Thing } from '@/lib/story'
import { cardShow, powers, type CardSetName } from '@/lib/train-show'
import type { Model } from '@/lib/types'
import { maxAbs, num, percent } from '@/lib/util'
import { Box, Row, Rows, useDigits, Vec, written } from './boxes'
import { Choices, Face, Grid, Held, Named, Pick, said, Shares } from './story-bits'
import css from './story.module.css'

export type Ctx = {
  story: Story
  things: Thing[]
  /** the machine this page reads */
  model: Model
  /** its guess for what was typed */
  out: ReturnType<typeof guess>
  add: (i: number) => void
  /** the learning of the reader's own cards: one round from where they are */
  show: ReturnType<typeof cardShow>
  rounds: number
  start: { model: Model; loss: number; right: number }
  at: number
  setAt: (at: number) => void
  train: (times: number) => void
  restart: () => void
}

export const roundsText = (n: number) => `${n} round${n === 1 ? '' : 's'}`

const table = (rows: number, cols: number, at: (row: number, col: number) => number) =>
  Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, d) => at(i, d)))

/** a table of numbers for each kind of card the machine has */
function Tables({ ctx, of, heads, lit, onPick }: {
  ctx: Ctx; of: (set: CardSetName) => number[][]; heads: (set: CardSetName) => string; lit?: number; onPick?: (i: number) => void
}) {
  const tables = ctx.show.sets.map((set) => ({ set, numbers: of(set) }))
  const max = maxAbs(tables.flatMap((t) => t.numbers))
  return (
    <>
      {tables.map(({ set, numbers }) => <Grid key={set} things={ctx.things} table={numbers} max={max} head={heads(set)} lit={lit} onPick={onPick} />)}
    </>
  )
}

const cardsHead = (ctx: Ctx, after = '') => (set: CardSetName) => `${ctx.show.one ? '' : `${set} `}cards${after}`
const named = (ctx: Ctx, ids: number[]) => ids.map((i) => ctx.things[i].name).join(ctx.story.typing ? '' : ', ')
const idsOf = (ctx: Ctx, clue: string) => [...clue].map((ch) => ctx.story.alphabet.indexOf(ch))

/** the question of the book that is being followed */
function followed(ctx: Ctx) {
  const at = Math.min(ctx.at, ctx.show.questions.length - 1)
  return { at, ...ctx.show.question(at) }
}

function QuestionPick({ ctx }: { ctx: Ctx }) {
  return (
    <label className={css.question}>
      Question{' '}
      <select value={ctx.at} onChange={(e) => ctx.setAt(Number(e.target.value))}>
        {ctx.show.questions.map((q, i) => <option key={i} value={i}>{i + 1}: {named(ctx, idsOf(ctx, q.clue))} → {ctx.things[q.y].name}</option>)}
      </select>
    </label>
  )
}

function Slip({ ctx }: { ctx: Ctx }) {
  const { story, model, out, things } = ctx
  const max = maxAbs(model.clue)
  const held = out.ids
  return (
    <Rows>
      {held.map((i, at) => (
        <Row key={at} label={<Named thing={things[i]} />}>
          {at > 0 && !story.join && '+'}
          <Vec values={model.clue[i]} max={max} />
        </Row>
      ))}
      <Row
        strong
        label={story.join ? 'side by side' : `add, then ÷ ${held.length}`}
        written={!story.join && `place 1: (${held.map((i) => num(model.clue[i][0], 3)).join(' + ')}) ÷ ${held.length} = ${num(out.pool[0], 3)}`}
      >
        <Vec values={out.pool} max={max} group={story.join ? model.clue[0].length : undefined} />
      </Row>
    </Rows>
  )
}

function Scores({ ctx }: { ctx: Ctx }) {
  const { story, model, out, things } = ctx
  const answers = model.answer ?? model.clue
  const max = maxAbs([out.pool, ...answers])
  const top = maxAbs([out.scores])
  return (
    <Rows>
      <Row strong label={story.words.slip}><Vec values={out.pool} max={max} /></Row>
      {things.map((thing, i) => (
        <Row
          key={i}
          label={<>× <Named thing={thing} /></>}
          written={`${written(out.pool.map((p, d) => `${num(p, 3)} × ${num(answers[i][d], 3)}`))} = ${num(out.scores[i], 3)}`}
        >
          <Vec values={answers[i]} max={max} /> = <Box v={out.scores[i]} max={top} />
        </Row>
      ))}
    </Rows>
  )
}

function Total({ ctx }: { ctx: Ctx }) {
  const digits = useDigits()
  const { all, less } = powers(ctx.out.scores)
  const e = less ? 'e^(score − biggest score)' : 'e^score'
  return (
    <p className={css.note}>
      share = {e} ÷ ({e} of every {ctx.story.words.thing}, added up{digits && ` = ${num(all, 3)}`})
    </p>
  )
}

function Blame({ ctx }: { ctx: Ctx }) {
  const { story, things, show } = ctx
  const q = followed(ctx)
  const [chosen, setChosen] = useState<number | null>(null)
  const i = chosen ?? q.y
  const size = (set: CardSetName) => show.table(show.before, set)[0].length
  // the cards that were scored, and the cards that were read
  const scored: CardSetName = show.one ? 'clue' : 'answer'
  const way1 = Array.from({ length: size(scored) }, (_, d) => show.parts(q.at, scored, i, d).way1)
  const way2 = Array.from({ length: size('clue') }, (_, d) => show.parts(q.at, 'clue', i, d).way2)
  const max = maxAbs([way1, way2])
  const blame = (set: CardSetName) => table(things.length, size(set), (row, d) => {
    const { way1, way2 } = show.parts(q.at, set, row, d)
    return way1 + way2
  })
  return (
    <>
      <QuestionPick ctx={ctx} />
      <p className={css.note}>Tap a {story.words.thing} to follow its blame.</p>
      <Rows>
        <Row label={<>way 1: <Named thing={things[i]} /></>} written={`complaint ${num(q.blame[i], 3)} × ${story.words.slip}`}>
          <Box v={q.blame[i]} max={1} /> × <Vec values={q.pool} max={maxAbs([q.pool])} /> = <Vec values={way1} max={max} />
        </Row>
        <Row label="way 2" written={`its part of the blame on the ${story.words.slip}, for every time it is one of the ${q.ids.length}`}>
          {q.ids.includes(i) ? <Vec values={way2} max={max} /> : <>not one of the {q.ids.length}, so nothing</>}
        </Row>
        {show.one && <Row strong label="together"><Vec values={way1.map((v, d) => v + way2[d])} max={max} /></Row>}
      </Rows>
      <Tables ctx={ctx} of={blame} heads={cardsHead(ctx, ': blame')} lit={i} onPick={setChosen} />
    </>
  )
}

function Change({ ctx }: { ctx: Ctx }) {
  const { story, things, show } = ctx
  const q = followed(ctx)
  const [chosen, setChosen] = useState<number | null>(null)
  const i = chosen ?? q.y
  const average = (set: CardSetName) => table(things.length, show.table(show.before, set)[0].length, (row, d) => show.weightBlame(set, row, d))
  return (
    <>
      <p className={css.note}>All {show.questions.length} questions, with the same cards. Then their average blame, then one change.</p>
      {show.sets.map((set) => {
        const old = show.table(show.before, set)[i]
        const next = show.table(show.after, set)[i]
        const blame = old.map((_, d) => show.weightBlame(set, i, d))
        const max = maxAbs(show.table(show.before, set))
        return (
          <Rows key={set}>
            <Row label={<>old {!show.one && set} <Named thing={things[i]} /></>}><Vec values={old} max={max} /></Row>
            <Row label={`− ${story.step} × blame`}><Vec values={blame} max={maxAbs(average(set))} /></Row>
            <Row strong label="new" written={`place 1: ${num(old[0], 3)} − ${story.step} × ${num(blame[0], 3)} = ${num(next[0], 3)}`}>
              <Vec values={next} max={max} />
            </Row>
          </Rows>
        )
      })}
      <Tables ctx={ctx} of={average} heads={cardsHead(ctx, ': average blame')} lit={i} onPick={setChosen} />
    </>
  )
}

function Kinds({ story }: { story: Story }) {
  const [kind, setKind] = useState(story.kinds[0].name)
  const now = story.kinds.find((k) => k.name === kind)!
  return (
    <>
      <h2 className={css.head}>The same walk on the other machines</h2>
      <Choices label="Kind of machine" value={kind} onChange={setKind} options={story.kinds.map((k) => [k.name, k.name])} />
      <p className={css.note}>{now.say}</p>
      <pre className={css.pre}><code>{now.code}</code></pre>
      <p className={css.note}>Next: <Link href="/">try it in the lab</Link>.</p>
    </>
  )
}

/** the reader's own cards, as tables */
const Own = ({ ctx }: { ctx: Ctx }) => (
  <Tables ctx={ctx} of={(set) => ctx.show.table(ctx.show.before, set)} heads={cardsHead(ctx, ' now')} />
)

export function pages(ctx: Ctx): Record<PageKey, () => ReactNode> {
  const { story, things, model, out, show, rounds, start } = ctx
  const words = story.words
  const held = <Held things={things} held={out.ids} cards={model.clue} max={maxAbs(model.clue)} />
  const numbers = [...model.clue, ...(model.answer ?? [])].reduce((n, card) => n + card.length, 0)
  return {
    menu: () => (
      <>
        <p className={css.note}>{things.length} {words.things}, {numbers} numbers.</p>
        <Tables ctx={ctx} of={(set) => (set === 'answer' ? model.answer! : model.clue)} heads={cardsHead(ctx)} />
      </>
    ),
    orders: () => held,
    slip: () => <Slip ctx={ctx} />,
    scores: () => <Scores ctx={ctx} />,
    shares: () => (
      <>
        <Total ctx={ctx} />
        <Shares things={things} values={out.shares} />
      </>
    ),
    pick: () => (
      <>
        {held}
        <p className={css.verdict}>
          {out.tie ? 'Every score is the same, so there is no best guess.' : <>{words.guesser} guesses <Face thing={things[out.guess]} size={28} /> {!story.typing && <b>{things[out.guess].name}</b>} ({percent(out.shares[out.guess])}).</>}
        </p>
        <Pick things={things} onPick={ctx.add} />
      </>
    ),
    book: () => (
      <>
        <ol className={css.book}>
          {idsOf(ctx, story.text).map((i, k) => (
            <li key={k} aria-label={said(things[i])}><Face thing={things[i]} size={story.typing ? 18 : 26} /></li>
          ))}
        </ol>
        <p className={css.note}>{story.text.length} {words.things} make {show.questions.length} questions.</p>
        <Rows>
          {show.questions.slice(0, 4).map((q, i) => <Row key={i} label={`question ${i + 1}`}>{named(ctx, idsOf(ctx, q.clue))} → <b>{things[q.y].name}</b></Row>)}
          <Row label="…">up to question {show.questions.length}</Row>
        </Rows>
      </>
    ),
    wrong: () => {
      const q = followed(ctx)
      return (
        <>
          <QuestionPick ctx={ctx} />
          <p className={css.verdict}>
            <b>{things[q.y].name}</b> came next. Its share was {percent(q.shares[q.y])}. loss = −ln({q.shares[q.y].toFixed(4)}) = <b>{q.loss.toFixed(3)}</b>
          </p>
          <Shares things={things} values={q.shares} came={q.y} />
        </>
      )
    },
    complaint: () => {
      const q = followed(ctx)
      return (
        <>
          <QuestionPick ctx={ctx} />
          <Rows>
            {things.map((thing, i) => (
              <Row key={i} strong={i === q.y} label={<Named thing={thing} />} written={`${q.shares[i].toFixed(3)} − ${i === q.y ? 1 : 0} = ${num(q.blame[i], 3)}`}>
                <Box v={q.shares[i]} max={1} /> − {i === q.y ? 1 : 0} = <Box v={q.blame[i]} max={1} />
              </Row>
            ))}
          </Rows>
        </>
      )
    },
    blame: () => <Blame ctx={ctx} />,
    change: () => <Change ctx={ctx} />,
    rounds: () => (
      <>
        <div className={css.choose}>
          {[1, 10, 100].map((n) => <button key={n} type="button" onClick={() => ctx.train(n)}>{roundsText(n)}</button>)}
          <button type="button" onClick={ctx.restart}>Start again</button>
        </div>
        <p className={css.verdict} aria-live="polite">
          {roundsText(rounds)}: loss <b>{show.loss.toFixed(3)}</b> (at the start {start.loss.toFixed(3)}), right <b>{show.right} of {show.total}</b> (at the start {start.right})
        </p>
        <Own ctx={ctx} />
      </>
    ),
    again: () => {
      const first = show.question(0)
      const before = cardShow(start.model, start.model).question(0)
      return (
        <>
          <Held things={things} held={first.ids} cards={show.before.clue} max={maxAbs(show.before.clue)} />
          <p className={css.verdict}>
            After {roundsText(rounds)}: <b>{things[first.y].name}</b> had {percent(before.shares[first.y])} before training and has <b>{percent(first.shares[first.y])}</b> now.
          </p>
          <Shares things={things} values={first.shares} came={first.y} />
          <Kinds story={story} />
        </>
      )
    },
  }
}
