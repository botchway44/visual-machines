'use client'

// One round of training a card machine, step by step: the question, the guess, how wrong, the blame back, the
// change, and the guess again.

import { useState } from 'react'
import { engine } from '@/lib/engine'
import { CardSetName, CardShow, fmt } from '@/lib/train-show'
import { num, percent, show as mark, spoken } from '@/lib/util'
import { wording } from '@/lib/wording'
import defaults from '@/lib/wording/cards.json'
import { Multiply, poolGroups, sweepMs } from './multiply'
import { ScoreFan } from './score-fan'
import { Numbers, Shares } from './parts'
import { CalcView, Choose, Each, places, Small, Times, TURN } from './train-bits'
import type { Part } from './walk'
import css from './lab.module.css'

export type CardPicks = {
  /** which question is followed */
  g: number
  setG: (g: number) => void
  /** which number is followed to its change */
  weight: { set: CardSetName; row: number; col: number }
  setWeight: (w: { set: CardSetName; row: number; col: number }) => void
}

type Props = { show: CardShow; picks: CardPicks; open: (calc: ReturnType<CardShow['pool']>) => void; writes: (model: CardShow['before']) => string }

export function WeightChoice({ show, picks, whole }: { show: CardShow; picks: CardPicks
  /** the whole card is shown, so there is no number to choose */
  whole?: boolean }) {
  const { set, row, col } = picks.weight
  const table = show.table(show.before, set)
  return (
    <div className={css.weightChoice}>
      {!show.one && <Choose label="cards" items={show.sets.map((s) => show.setName(s))} value={show.sets.indexOf(set)} onChange={(i) => picks.setWeight({ set: show.sets[i], row, col: 0 })} />}
      <Choose label="letter" items={show.letters.map(mark)} value={row} onChange={(r) => picks.setWeight({ set, row: r, col })} />
      {!whole && <Choose label="number" items={places(table[0].length)} value={col} onChange={(d) => picks.setWeight({ set, row, col: d })} />}
    </div>
  )
}

/** the shares of the right letters and the biggest, before and after */
export function BeforeAfter({ show, g }: { show: CardShow; g: number }) {
  const q = show.question(g)
  const now = engine.forward(show.after, q.clue)
  const shown = [q.y]
  for (const j of show.letters.map((_, j) => j).sort((a, b) => q.shares[b] - q.shares[a])) if (shown.length < 5 && j !== q.y) shown.push(j)
  return (
    <Small
      label="Shares before and after this round"
      head={['letter', 'before', 'after']}
      rows={shown.map((j) => ({ name: mark(show.letters[j]), strong: j === q.y, cells: [percent(q.shares[j]), percent(now.shares[j])] }))}
    />
  )
}

/** how many letters and places are shown before the rest are asked for */
const ROWS = 6, COLS = 6
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i)

/** Way 2 as rows of boxes: every letter's blame times its answer card, added downwards into the pool blame,
 *  which is then cut back into the cards the pool was made of. */
function WayTwo({ show, g, open, say }: { show: CardShow; g: number; open: Props['open']; say: ReturnType<typeof wording> }) {
  const [all, setAll] = useState(false)
  const q = show.question(g)
  const { letters, size, join } = show
  const width = q.poolBlame.length
  const fewRows = !all && letters.length > ROWS + 2
  const fewCols = !all && width > COLS + 2
  const cols = upTo(fewCols ? COLS : width)
  // the right letter and those with the most blame lead
  const order = upTo(letters.length).sort((a, b) => Math.abs(q.blame[b]) - Math.abs(q.blame[a]))
  const listed = fewRows ? order.slice(0, ROWS) : upTo(letters.length)
  const rest = fewRows ? order.slice(ROWS) : []
  const product = (j: number, d: number) => q.blame[j] * show.answers[j][d]
  const own = upTo(fewCols || (!all && size > COLS + 2) ? COLS : size)
  const ids = Array.from(new Set(q.ids))
  const repeated = ids.filter((id) => q.ids.filter((other) => other === id).length > 1)
  const n = q.ids.length
  return (
    <>
      <section className={css.block}>
        <h2>1. Multiply each answer card by its letter's blame</h2>
        {listed.map((j) => <Times key={j} wide={all} name={`card ${mark(letters[j])}`} values={show.answers[j]} by={q.blame[j]} byName={<>blame of {mark(letters[j])}</>} result={<>{mark(letters[j])} result</>} said={`blame of ${spoken(letters[j])} times its answer card`} />)}
        {rest.length > 0 && <p className={css.note}>{rest.length} more letters are multiplied the same way. “Show all” shows each one.</p>}
      </section>
      <Numbers title="2. Add every letter's results, down each column" rows={[
        ...listed.map((j) => ({ name: <>{mark(letters[j])} result</>, said: `blame of ${spoken(letters[j])} times its answer card`, values: cols.map((d) => product(j, d)) })),
        ...(rest.length ? [{ name: `other ${rest.length} letters`, said: 'the other letters, added', values: cols.map((d) => rest.reduce((sum, j) => sum + product(j, d), 0)), faded: true }] : []),
        { name: '= pool blame', said: 'pool blame', values: cols.map((d) => q.poolBlame[d]), strong: true, open: (d: number) => open(show.poolBlame(g, d)) },
      ]} />
      <p className={css.note}>{say(`train.way2.${join ? 'join' : 'average'}`)}</p>
      <Numbers title={join ? '3. Cut it back into the clue cards' : `3. Share it between the ${n} clue cards`} rows={
        join
          ? q.ids.map((id, p) => ({ name: <>{mark(letters[id])}<small>pool {p * size + 1} to {(p + 1) * size}</small></>, said: `blame for the card of ${spoken(letters[id])}, letter ${p + 1}`, values: own.map((d) => q.poolBlame[p * size + d]) }))
          : [
              { name: 'pool blame', said: 'pool blame', values: own.map((d) => q.poolBlame[d]) },
              { name: `÷ ${n}, to each`, said: 'blame for each clue card', values: own.map((d) => q.poolBlame[d] / n), strong: true },
            ]
      } />
      {repeated.length > 0 && (
        <Numbers title="A letter that is in the clue twice gets both, added" rows={repeated.map((id) => ({
          name: mark(letters[id]), said: `Way 2, blame on the card of ${spoken(letters[id])}`, strong: true,
          values: own.map((d) => show.parts(g, 'clue', id, d).way2), open: (d: number) => open(show.way2(g, id, d)),
        }))} />
      )}
      {(letters.length > ROWS + 2 || width > COLS + 2) && <p className={css.note}><button type="button" className={css.link} aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : 'Show all'}</button></p>}
    </>
  )
}

/** every question's blame for one number, multiplied out side by side, then added and divided */
function Average({ show, g, set, row, col }: { show: CardShow; g: number } & CardPicks['weight']) {
  const many = show.total
  const listed = upTo(many > 8 ? 5 : many).map((k) => (g + k) % many)
  const parts = upTo(many).map((k) => show.parts((g + k) % many, set, row, col))
  const values = parts.map((p) => p.way1 + p.way2)
  const rest = values.slice(listed.length)
  const terms = [...values.slice(0, listed.length), ...(rest.length ? [rest.reduce((s, v) => s + v, 0)] : [])]
  const total = values.reduce((s, v) => s + v, 0)
  const one = show.one || set === 'answer'
  const two = show.one || set === 'clue'
  const letter = mark(show.letters[row])
  const last = (v: number) => (rest.length ? [v] : [])
  const restOf = (of: (p: { way1: number; way2: number }) => number) => last(parts.slice(listed.length).reduce((s, p) => s + of(p), 0))
  // the other questions come as one column, which has no single multiplication
  const each = (of: (k: number) => number) => listed.map(of)
  const blank = (v: number) => (Number.isNaN(v) ? '' : fmt(v))
  return (
    <>
      <p className={css.note}>We walked through question {g + 1}. Every other question is worked out the same way, with the same numbers on the cards: nothing changes until all are added.</p>
      <Numbers
        title={`1. Each question's blame for number ${col + 1} on the ${show.setName(set)} of ${spoken(show.letters[row])}`}
        heads={[...listed.map((k) => `question ${k + 1}`), `other ${rest.length}`]}
        rows={[
          ...(one ? [
            { name: <>blame of {letter}</>, said: 'blame of the letter', values: [...each((k) => show.question(k).blame[row]), ...last(NaN)], format: blank },
            { name: <>× pool number {col + 1}</>, said: 'pool number', values: [...each((k) => show.question(k).pool[col]), ...last(NaN)], format: blank },
            { name: '= Way 1', said: 'Way 1 blame', values: [...listed.map((_, i) => parts[i].way1), ...restOf((p) => p.way1)], format: fmt, strong: !two },
          ] : []),
          ...(two ? [{ name: one ? '+ Way 2' : 'Way 2', said: 'Way 2 blame', values: [...listed.map((_, i) => parts[i].way2), ...restOf((p) => p.way2)], format: fmt, strong: !one }] : []),
          ...(one && two ? [{ name: '= blame', said: 'blame', values: terms, format: fmt, strong: true }] : []),
        ]}
      />
      <section className={css.block}>
        <h2>2. Add them, then divide by the {many} {many === 1 ? 'question' : 'questions'}</h2>
        <p className={css.sumBoxes}>
          {terms.map((v, i) => <span key={i}>{i > 0 && '+ '}<b>{fmt(v)}</b></span>)}
          <span>= <b>{fmt(total)}</b></span>
          <span>÷ <b>{many}</b></span>
          <span>= <b data-result="true">{fmt(show.weightBlame(set, row, col))}</b> average blame</span>
        </p>
      </section>
    </>
  )
}

/** one card's change, as two sums a reader can follow down the columns */
function Change({ show, set, row, open }: { show: CardShow; set: CardPicks['weight']['set']; row: number; open: Props['open'] }) {
  const [all, setAll] = useState(false)
  const old = show.table(show.before, set)[row]
  const now = show.table(show.after, set)[row]
  const long = old.length > COLS + 2
  const cols = upTo(long && !all ? COLS : old.length)
  const blame = upTo(old.length).map((d) => show.weightBlame(set, row, d))
  const step = show.before.step
  const card = `the ${show.setName(set)} of ${spoken(show.letters[row])}`
  return (
    <>
      <section className={css.block}>
        <h2>1. How much to change {card}</h2>
        <Times wide={all} name="average blame" values={blame} by={step} byName="step size" result="change" said="change" format={fmt} />
      </section>
      <Numbers title="2. Take the change away from the old number" rows={[
        { name: 'old number', said: 'old number', values: cols.map((d) => old[d]), format: fmt },
        { name: '− change', said: 'change', values: cols.map((d) => step * blame[d]), format: fmt },
        { name: '= new number', said: 'new number', values: cols.map((d) => now[d]), format: fmt, strong: true, open: (d: number) => open(show.change(set, row, d)) },
        { name: 'so it went', said: 'so it went', values: cols.map((d) => now[d] - old[d]), format: (v: number) => (v > 0 ? '↑ up' : v < 0 ? '↓ down' : 'same'), faded: true },
      ]} />
      {long && <p className={css.note}><button type="button" className={css.link} aria-expanded={all} onClick={() => setAll(!all)}>{all ? `Show the first ${COLS}` : `Show all ${old.length}`}</button></p>}
    </>
  )
}

/** a long list would make the page slow, so it holds the questions around the one that is followed */
const LISTED = 3000

export function cardTrainParts({ show, picks, open, writes }: Props): Part[] {
  const g = Math.min(picks.g, show.questions.length - 1)
  const q = show.question(g)
  const { letters, size, join, one } = show
  const n = q.ids.length
  const names = q.ids.map((id) => mark(letters[id]))
  const many = show.questions.length
  const from = many > LISTED ? Math.max(0, Math.min(g - LISTED / 2, many - LISTED)) : 0
  const { set, row, col } = picks.weight
  const ofLetters = letters.map(mark)
  const say = wording(defaults, show.before.wording, {
    card: one ? 'card' : 'clue card', answerCard: one ? 'card' : 'answer card', answerCardNamed: one ? 'card' : 'answer card (output embedding)', read: n, count: letters.length,
    total: show.total, number: (g + 1).toLocaleString('en-US'), right: mark(letters[q.y]), step: show.before.step,
  })
  const how = join ? 'join' : 'average'

  /** play shows the first few of a row of sums */
  const few = (n: number) => Math.min(3, n)

  return [
    {
      key: 'question',
      title: say('train.question.title'),
      say: say(`train.question.say${show.total === 1 ? '.one' : ''}`),
      body: (
        <>
          <div className={css.choose}>
            <span>question</span>
            <button type="button" className={css.btn} aria-label="Question before" onClick={() => picks.setG((g + many - 1) % many)}>‹</button>
            <select className={css.speed} aria-label="Which question" value={g} onChange={(e) => picks.setG(Number(e.target.value))}>
              {show.questions.slice(from, from + LISTED).map((_, k) => <option key={from + k} value={from + k}>{from + k + 1}. {show.titleOf(from + k)}</option>)}
            </select>
            <button type="button" className={css.btn} aria-label="Next question" onClick={() => picks.setG((g + 1) % many)}>›</button>
          </div>
          <div className={css.tiles}>
            {names.map((name, p) => (
              <div key={p} className={css.tile} style={{ ['--i' as string]: p }}><b>{name}</b><span>letter {p + 1}</span></div>
            ))}
            <div className={`${css.tile} ${css.tileRight}`} style={{ ['--i' as string]: n }}><b>?</b><span>answer</span></div>
          </div>
          <p className={css.note}>{say('train.question.answer')}</p>
        </>
      ),
    },
    {
      key: 'cards',
      title: say(`train.cards.title.${how}`),
      wait: few(q.pool.length) * TURN,
      say: say(`train.cards.say.${how}`),
      body: (
        <>
          <Each label="pool number" items={places(q.pool.length)} tour={3}>{(d) => <CalcView calc={show.pool(g, d)} />}</Each>
          <Numbers
            rows={[
              ...q.ids.map((id, p) => ({ name: <>{mark(letters[id])}<small>letter {p + 1}</small></>, said: `card of ${spoken(letters[id])}`, values: show.before.clue[id] })),
              ...(join ? [] : [{ name: 'pool', said: 'pool', values: q.pool, strong: true, open: (d: number) => open(show.pool(g, d)) }]),
            ]}
          />
          {join && <Numbers title="The pool: the cards side by side" rows={[{ name: 'pool', said: 'pool', values: q.pool, strong: true, open: (d) => open(show.pool(g, d)) }]} />}
        </>
      ),
    },
    {
      key: 'scores',
      title: say('train.scores.title'),
      say: say('train.scores.say'),
      wait: sweepMs(q.pool.length, letters.length, 600),
      paced: true,
      brief: 9000,
      body: (
        <Multiply
          key={`${g}`}
          tokens={letters}
          groups={poolGroups(names, size, join)}
          pool={q.pool}
          cards={show.answers}
          scores={q.scores}
          shares={q.shares}
          guess={q.guess}
          first={q.y}
          pace={600}
          unit="letter"
          poolName="Pool number"
          diagram={(j, seen) => <ScoreFan tokens={letters} values={q.pool} cards={show.answers} scores={q.scores} shares={q.shares} say={say} leftTitle="pool" rightTitle="scores" chosen={j} answerCard seen={seen} />}
        />
      ),
    },
    {
      key: 'shares',
      title: say('train.shares.title'),
      wait: 3 * TURN,
      say: say('train.shares.say'),
      body: (
        <>
          <Each label="letter" items={ofLetters} start={q.y} tour={3}>{(j) => <CalcView calc={show.share(g, j)} />}</Each>
          <Shares tokens={letters} scores={q.scores} shares={q.shares} guess={q.guess} answer={q.y} openPower={(j) => open(show.share(g, j))} openShare={(j) => open(show.share(g, j))} openTotal={() => open(show.shareTotal(g))} />
        </>
      ),
    },
    {
      key: 'loss',
      title: say('train.loss.title'),
      say: say('train.loss.say'),
      body: (
        <>
          <CalcView calc={show.questionLoss(g)} />
          <p className={css.lossLine}>The average loss over all {show.total} questions is <b>{num(show.loss, 4)}</b>. The biggest share was right for <b>{show.right}</b> of them.</p>
        </>
      ),
    },
    {
      key: 'letter-blame',
      title: say('train.blame.title'),
      wait: 3 * TURN,
      say: say('train.blame.say'),
      body: (
        <>
          <Each label="letter" items={ofLetters} start={q.y} tour={3}>{(j) => <CalcView calc={show.letterBlame(g, j)} />}</Each>
          <p className={css.note}>{say('train.blame.sign')}</p>
          <Small
            label="Blame of every letter"
            head={['letter', 'share it got', '− share it should have got', '= blame']}
            rows={letters.map((ch, j) => ({ name: mark(ch), strong: j === q.y, cells: [fmt(q.shares[j]), j === q.y ? 1 : 0, fmt(q.blame[j])] }))}
          />
        </>
      ),
    },
    {
      key: 'way1',
      title: say(`train.way1.title${one ? '.one' : ''}`),
      wait: 2 * TURN,
      say: say('train.way1.say'),
      body: (
        <Each label="letter" items={ofLetters} start={q.y}>
          {(j) => <Times key={j} name="pool" values={q.pool} by={q.blame[j]} byName={<>blame of {mark(letters[j])}</>} result={<>for card {mark(letters[j])}</>} said={`blame on the card of ${spoken(letters[j])}`} open={(d) => open(show.way1(g, j, d))} />}
        </Each>
      ),
    },
    {
      key: 'way2',
      title: say(`train.way2.title${one ? '.one' : ''}`),
      wait: 2 * TURN,
      say: say('train.way2.say'),
      body: <WayTwo key={g} show={show} g={g} open={open} say={say} />,
    },
    {
      key: 'average',
      title: say('train.average.title'),
      wait: 2 * TURN,
      say: say(`train.average.say${show.total === 1 ? '.one' : ''}`),
      body: (
        <>
          <WeightChoice show={show} picks={picks} />
          <Average show={show} g={g} set={set} row={row} col={col} />
        </>
      ),
    },
    {
      key: 'change',
      title: say('train.change.title'),
      say: say('train.change.say'),
      body: (
        <>
          <WeightChoice show={show} picks={picks} whole />
          <Change show={show} set={set} row={row} open={open} />
        </>
      ),
    },
    {
      key: 'again',
      title: say('train.again.title'),
      say: say('train.again.say'),
      body: (
        <>
          <p className={css.note}>Question {(g + 1).toLocaleString('en-US')}: {show.titleOf(g)}</p>
          <BeforeAfter show={show} g={g} />
          <p className={css.lossLine}>
            Loss for this question: <b>{num(q.loss, 4)}</b> → <b>{num(lossAfter(show, g), 4)}</b>
            {lossAfter(show, g) > q.loss && `. ${say('train.again.worse')}`}
          </p>
          <p className={css.note}>What it writes now:</p>
          <p className={css.trainSaid}>{writes(show.after)}</p>
        </>
      ),
    },
  ]
}

/** the loss of one question with the new weights */
export function lossAfter(show: CardShow, g: number) {
  const { clue, y } = show.questions[g]
  return -Math.log(engine.forward(show.after, clue).shares[y])
}
