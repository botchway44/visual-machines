'use client'

// One round of training a card machine, step by step: the question, the guess, how wrong, the blame back, the
// change, and the guess again.

import { ReactNode, useState } from 'react'
import { engine } from '@/lib/engine'
import { CardSetName, CardShow, fmt } from '@/lib/train-show'
import { num, percent, show as mark, spoken } from '@/lib/util'
import { wording } from '@/lib/wording'
import defaults from '@/lib/wording/cards.json'
import { Multiply, poolGroups, sweepMs } from './multiply'
import { ScoreFan } from './score-fan'
import { AverageGrids, ChangeGrid } from './average-grid'
import { Given, Value } from './given'
import { Numbers, Shares } from './parts'
import { Wires } from './stage'
import { Choose, Each, places, Small, TURN } from './train-bits'
import type { Part } from './walk'
import { useMore } from './more'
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

/** boxes joined straight across, as on the guess screens: left, what is done to it, and what comes out */
function Across({ trace, leftTitle, left, besideTitle, beside, sign, rightTitle, right, names, text }: { trace?: string; leftTitle: string; left: number[]; besideTitle?: ReactNode; beside?: number[]; sign?: string; rightTitle: string; right: number[]; names?: string[]; text?: (v: number) => string }) {
  const node = (values: number[], name: (d: number) => string, write = fmt) => values.map((value, d) => ({ name: name(d), value, text: write(value) }))
  const place = (d: number) => names?.[d] ?? `${d + 1}`
  return (
    <Wires
      trace={trace}
      leftTitle={leftTitle}
      besideTitle={besideTitle}
      rightTitle={rightTitle}
      left={node(left, (d) => `${d + 1}`)}
      beside={beside && node(beside, () => sign!, text ?? fmt)}
      right={node(right, place)}
      wires={right.map((v, d) => ({ from: d, to: d, weight: v }))}
      longest={names ? 6 : 2}
    />
  )
}

/** what was added, box by box, and what came out */
function Sum({ terms, after, pick, trace }: { terms: number[]; after: ReactNode; trace?: string
  /** lit like the column of a table that holds the same numbers */
  pick?: boolean }) {
  const [n, more] = useMore(terms.length, 6, 12, 'terms', 4)
  const shown = terms.slice(0, n)
  const rest = terms.slice(shown.length)
  return (
    <>
    <p className={css.sumBoxes}>
      {shown.map((v, i) => <span key={i}>{i > 0 && '+ '}<b data-pick={pick || undefined} data-term={trace && `${trace}:${i}`}>{fmt(v)}</b></span>)}
      {rest.length > 0 && <span>+ <b>{fmt(rest.reduce((s, v) => s + v, 0))}</b> the other {rest.length}</span>}
      {after}
    </p>
    {more}
    </>
  )
}

/** how many places of a long card are shown before the rest are asked for */
const COLS = 6, ROWS = 6
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i)

/** Way 2 drawn like the scores, the other way round: every letter's blame times a number on its card flows into
 *  one pool number. Then the pool blame is cut back into the cards the pool was made of. */
/** one number of the pool */
function PoolSum({ show, g, d }: { show: CardShow; g: number; d: number }) {
  const q = show.question(g)
  const { letters, size, join } = show
  if (join) {
    const p = Math.floor(d / size), id = q.ids[p]
    return <Given name={<>pool number {d + 1}</>} sum={['A']} result={q.pool[d]} values={[['A', <>number {(d % size) + 1} on the card of {mark(letters[id])}, letter {p + 1}</>, show.before.clue[id][d % size]]]} more="The cards sit side by side, so the number is copied." />
  }
  // a long clue: the first cards by name, the rest as one
  const named = q.ids.length > 6 ? 3 : q.ids.length
  const values: Value[] = q.ids.slice(0, named).map((id, p) => ['ABCDEF'[p], <>number {d + 1} on the card of {mark(letters[id])}</>, show.before.clue[id][d]])
  if (named < q.ids.length) values.push(['R', `the other ${q.ids.length - named} cards, added`, q.ids.slice(named).reduce((s, id) => s + show.before.clue[id][d], 0)])
  const letters_ = values.map(([l]) => l)
  values.push(['N', 'letters in the clue', q.ids.length])
  return <Given name={<>pool number {d + 1}</>} sum={['(', ...letters_.flatMap((l, i) => (i ? ['+', l] : [l])), ')', '÷', 'N']} result={q.pool[d]} values={values} />
}

/** one letter's share */
function ShareSum({ show, g, j }: { show: CardShow; g: number; j: number }) {
  const q = show.question(g)
  const top = Math.max(...q.scores)
  // big scores would give numbers too large to read, so the biggest is taken away first: the shares stay the same
  const off = top > 20 ? top : 0
  const values: Value[] = [['A', <>score of {mark(show.letters[j])}</>, q.scores[j]], ['B', `e to the score of each of the ${show.letters.length} letters, added`, q.scores.reduce((s, v) => s + Math.exp(v - off), 0)]]
  if (off) values.push(['C', 'the biggest score', off])
  return <Given name={<>share of {mark(show.letters[j])}</>} sum={off ? ['e^(', 'A', '−', 'C', ')', '÷', 'B'] : ['e^', 'A', '÷', 'B']} result={q.shares[j]} values={values} />
}

function WayTwo({ show, g, open, say }: { show: CardShow; g: number; open: Props['open']; say: ReturnType<typeof wording> }) {
  const [at, setAt] = useState(0)
  const q = show.question(g)
  const { letters, size, join } = show
  const width = q.poolBlame.length
  const d = Math.min(at, width - 1)
  const product = (j: number, k: number) => q.blame[j] * show.answers[j][k]
  const ids = Array.from(new Set(q.ids))
  const repeated = ids.filter((id) => q.ids.filter((other) => other === id).length > 1)
  const n = q.ids.length
  return (
    <>
      <section className={css.block}>
        <h2>1. Every letter sends blame to the pool</h2>
        <Choose label="pool number" items={places(width)} value={d} onChange={setAt} />
        <Given name={<>pool blame {d + 1}</>} sum={['A', '×', 'B']} result={product(q.y, d)} values={[
          ['A', <>blame of {mark(letters[q.y])}</>, q.blame[q.y]],
          ['B', <>number {d + 1} on the {show.one ? 'card' : 'answer card'} of {mark(letters[q.y])}</>, show.answers[q.y][d]],
        ]} more={`One of ${letters.length} multiplications, one for each letter. All of them added: pool blame ${d + 1}, ${fmt(q.poolBlame[d])}.`} />
        <Wires
          trace="way2"
          leftTitle="blame"
          besideTitle={<>card, number {d + 1}</>}
          rightTitle="pool blame"
          left={letters.map((ch, j) => ({ name: mark(ch), value: q.blame[j], text: fmt(q.blame[j]) }))}
          beside={letters.map((_, j) => ({ name: '×', value: show.answers[j][d], text: fmt(show.answers[j][d]) }))}
          right={q.poolBlame.map((v, k) => ({ name: `${k + 1}`, value: v, text: fmt(v) }))}
          focus={d}
          wires={upTo(width).flatMap((k) => letters.map((_, j) => ({ from: j, to: k, weight: product(j, k) })))}
          longest={2}
        />
        <Sum pick trace="way2" terms={letters.map((_, j) => product(j, d))} after={<span>= <button type="button" onClick={() => open(show.poolBlame(g, d))}>{fmt(q.poolBlame[d])}</button> pool blame {d + 1}</span>} />
      </section>
      <Every trace="way2" show={show} title="Every letter and every pool number, added down each column" place={d} values={(j) => upTo(width).map((k) => product(j, k))} beside={(j) => `× ${fmt(q.blame[j])}`} extra={[{ name: '= pool blame', values: q.poolBlame }]} />
      <section className={css.block}>
        <h2>{join ? '2. Cut it back into the clue cards' : `2. Share it between the ${n} clue cards`}</h2>
        {join
          ? <Given name={<>blame for number 1 on the clue card of {mark(letters[q.ids[0]])}</>} sum={['A']} result={q.poolBlame[0]} values={[['A', 'pool blame 1, the same place in the pool', q.poolBlame[0]]]} more="The pool is the cards side by side, so each card takes the pool blame at its own places." />
          : <Given name={<>blame for number {d + 1} on each clue card</>} sum={['A', '÷', 'B']} result={q.poolBlame[d] / n} values={[['A', <>pool blame {d + 1}</>, q.poolBlame[d]], ['B', 'letters in the clue', n]]} />}
        <Across
          leftTitle="pool blame"
          left={q.poolBlame}
          rightTitle="clue card blame"
          names={join ? upTo(width).map((k) => `${mark(letters[q.ids[Math.floor(k / size)]])} ${(k % size) + 1}`) : undefined}
          besideTitle={join ? undefined : 'shared'}
          beside={join ? undefined : q.poolBlame.map(() => n)}
          sign="÷"
          text={String}
          right={join ? q.poolBlame : q.poolBlame.map((v) => v / n)}
        />
      </section>
      {repeated.length > 0 && (
        <Numbers title="A letter that is in the clue twice gets both, added" rows={repeated.map((id) => ({
          name: mark(letters[id]), said: `Way 2, blame on the card of ${spoken(letters[id])}`, strong: true,
          values: upTo(size).map((k) => show.parts(g, 'clue', id, k).way2), open: (k: number) => open(show.way2(g, id, k)),
        }))} />
      )}
    </>
  )
}

/** the same sum for every letter, under the drawing of one of them: the one drawn is lit */
function Every({ show, title, chosen, values, beside, extra, place, trace, along }: { trace?: string; along?: string; show: CardShow; title: string; chosen?: number; values: (j: number) => number[]; beside?: (j: number) => string; extra?: { name: string; values: number[] }[]
  /** the place picked above, whose column is lit */
  place?: number }) {
  const width = values(0).length
  const [shownCols, moreCols] = useMore(width, COLS, COLS, 'places')
  const [shownRows, moreRows] = useMore(show.letters.length, ROWS, ROWS, 'letters')
  // the picked place stays in sight when the others are put away
  const cols = [...upTo(shownCols), ...(place !== undefined && place >= shownCols ? [place] : [])]
  // a long alphabet: the first few letters and the one drawn above, the others on request
  const listed = upTo(show.letters.length).filter((j) => j < shownRows || j === chosen)
  const rest = upTo(show.letters.length).filter((j) => !listed.includes(j))
  return (
    <>
      <Numbers title={title} heads={cols.map((d) => d + 1)} pick={place === undefined ? undefined : cols.indexOf(place)} rows={[
        ...listed.map((j) => ({ name: beside ? <>{mark(show.letters[j])}<small>{beside(j)}</small></> : mark(show.letters[j]), said: `${title}, ${spoken(show.letters[j])}`, strong: j === chosen, term: trace && `${trace}:${j}`, along: j === chosen ? along : undefined, values: cols.map((d) => values(j)[d]), format: fmt })),
        // where the columns are added, the letters not listed still count
        ...(extra && rest.length ? [{ name: `other ${rest.length} letters`, said: 'the other letters, added', faded: true, values: cols.map((d) => rest.reduce((sum, j) => sum + values(j)[d], 0)), format: fmt }] : []),
        ...(extra ?? []).map((row) => ({ name: row.name, said: row.name, strong: true, values: cols.map((d) => row.values[d]), format: fmt })),
      ]} />
      {moreRows}
      {moreCols}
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
      {one && !two && !rest.length ? (
        <section className={css.block}>
          <h2>1. Each question's blame for number {col + 1} on the {show.setName(set)} of {spoken(show.letters[row])}</h2>
          <p className={css.plainLead}>Each question brings its <b>blame of {letter}</b> and its <b>pool number {col + 1}</b>. Multiply them, and every result flows into one total.</p>
          <Wires
            trace="average"
            leftTitle="blame"
            besideTitle={`pool ${col + 1}`}
            rightTitle="total"
            left={listed.map((k) => ({ name: `q${k + 1}`, value: show.question(k).blame[row], text: fmt(show.question(k).blame[row]) }))}
            beside={listed.map((k) => ({ name: '×', value: show.question(k).pool[col], text: fmt(show.question(k).pool[col]) }))}
            right={[{ name: '=', value: total, text: fmt(total) }]}
            wires={listed.map((_, i) => ({ from: i, to: 0, weight: values[i] }))}
            longest={2}
          />
        </section>
      ) : <Numbers
        termCol="average"
        pick={-1}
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
      />}
      <section className={css.block}>
        <h2>2. Add them, then divide by the {many} {many === 1 ? 'question' : 'questions'}</h2>
        <Sum trace="average" terms={terms} after={<>
          <span>= <b>{fmt(total)}</b></span>
          <span>÷ <b>{many}</b></span>
          <span>= <b data-result="true">{fmt(show.weightBlame(set, row, col))}</b> average blame</span>
        </>} />
      </section>
    </>
  )
}

/** one card's change, as two sums drawn like the guess screens */
function Change({ show, set, row }: { show: CardShow; set: CardPicks['weight']['set']; row: number }) {
  const old = show.table(show.before, set)[row]
  const now = show.table(show.after, set)[row]
  const blame = upTo(old.length).map((d) => show.weightBlame(set, row, d))
  const step = show.before.step
  const change = blame.map((v) => v * step)
  return (
    <>
      <section className={css.block}>
        <h2>1. How much to change the {show.setName(set)} of {spoken(show.letters[row])}</h2>
        <p className={css.plainLead}>Each number has its <b>average blame</b>. Multiply it by the <b>step size</b>, and that is its <b>change</b>.</p>
        <Across trace="change" leftTitle="blame" left={blame} besideTitle="step" beside={blame.map(() => step)} sign="×" text={String} rightTitle="change" right={change} />
      </section>
      <section className={css.block}>
        <h2>2. Take the change away from the old number</h2>
        <p className={css.plainLead}>A change <b>below zero</b> moves the number <b>up</b>. A change <b>above zero</b> moves it <b>down</b>.</p>
        <Across trace="change" leftTitle="old number" left={old} besideTitle="change" beside={change} sign="−" rightTitle="new number" names={change.map((v) => (v < 0 ? '↑' : v > 0 ? '↓' : '='))} right={now} />
      </section>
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
      say: '',
      body: (
        <>
          <Each label="pool number" items={places(q.pool.length)} tour={3}>{(d) => <PoolSum show={show} g={g} d={d} />}</Each>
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
      say: '',
      wait: sweepMs(q.pool.length, letters.length, 600),
      paced: true,
      brief: 9000,
      body: (
        <>
        <Given name={<>score of {mark(letters[q.y])}</>} sum={['A', '×', 'B']} result={show.answers[q.y][0] * q.pool[0]} values={[
          ['A', <>number 1 on the {one ? 'card' : 'answer card'} of {mark(letters[q.y])}</>, show.answers[q.y][0]],
          ['B', 'pool number 1', q.pool[0]],
        ]} more={`The first of ${q.pool.length} places. Each place the same way, then all added: the score, ${fmt(q.scores[q.y])}.`} />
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
        </>
      ),
    },
    {
      key: 'shares',
      title: say('train.shares.title'),
      wait: 3 * TURN,
      say: '',
      body: (
        <>
          <Each label="letter" items={ofLetters} start={q.y} tour={3}>{(j) => <ShareSum show={show} g={g} j={j} />}</Each>
          <Shares tokens={letters} scores={q.scores} shares={q.shares} guess={q.guess} answer={q.y} openPower={(j) => open(show.share(g, j))} openShare={(j) => open(show.share(g, j))} openTotal={() => open(show.shareTotal(g))} />
        </>
      ),
    },
    {
      key: 'loss',
      title: say('train.loss.title'),
      say: '',
      body: (
        <>
          <Given name="loss" sum={['−ln(', 'A', ')']} result={q.loss} values={[['A', <>share of the right letter, {mark(letters[q.y])}</>, q.shares[q.y]]]} />
          <p className={css.lossLine}>The average loss over all {show.total} questions is <b>{num(show.loss, 4)}</b>. The biggest share was right for <b>{show.right}</b> of them.</p>
        </>
      ),
    },
    {
      key: 'letter-blame',
      title: say('train.blame.title'),
      wait: 3 * TURN,
      say: '',
      body: (
        <>
          <Each label="letter" items={ofLetters} start={q.y} tour={3}>{(j) => <Given name={<>blame of {mark(letters[j])}</>} sum={['A', '−', 'B']} result={q.blame[j]} values={[
            ['A', <>share {mark(letters[j])} got</>, q.shares[j]],
            ['B', <>share it should have got ({j === q.y ? 'the right letter: 1' : 'not the right letter: 0'})</>, j === q.y ? 1 : 0],
          ]} more={say('train.blame.sign')} />}</Each>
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
      say: '',
      body: (
        <Each label="letter" items={ofLetters} start={q.y}>
          {(j) => (
            <div>
              <Given name={<>blame for number 1 on the {one ? 'card' : 'answer card'} of {mark(letters[j])}</>} sum={['A', '×', 'B']} result={q.blame[j] * q.pool[0]} values={[
                ['A', <>blame of {mark(letters[j])}</>, q.blame[j]],
                ['B', 'pool number 1', q.pool[0]],
              ]} more="Every other number on the card: the same A, times its own pool number." />
              <Across trace="way1" leftTitle="pool" left={q.pool} besideTitle={<>blame of {mark(letters[j])}</>} beside={q.pool.map(() => q.blame[j])} sign="×" rightTitle={`for card ${mark(letters[j])}`} right={q.pool.map((v) => q.blame[j] * v)} />
              <Every along="way1" show={show} title={one ? 'Blame for every card, worked out the same way' : 'Blame for every answer card, worked out the same way'} chosen={j} values={(k) => q.pool.map((v) => q.blame[k] * v)} beside={(k) => `pool × ${fmt(q.blame[k])}`} />
            </div>
          )}
        </Each>
      ),
    },
    {
      key: 'way2',
      title: say(`train.way2.title${one ? '.one' : ''}`),
      wait: 2 * TURN,
      say: '',
      body: <WayTwo key={g} show={show} g={g} open={open} say={say} />,
    },
    ...([1, 2] as const).map((way) => {
      // each way has its own screen, with its own cards: one card does both jobs, so it is the same card twice
      const own: CardSetName = way === 1 && !show.one ? 'answer' : 'clue'
      const d = Math.min(col, show.table(show.before, own)[0].length - 1)
      return {
        key: way === 1 ? 'average' : 'average2',
        title: say(way === 1 ? 'train.average.title' : 'train.average2.title'),
        wait: 2 * TURN,
        say: '',
        body: (
          <>
            <AverageGrids key={g} show={show} g={g} start={col} way={way}>
            {/* one card's number needs both ways, so it is worked out once, after the second */}
            {(!show.one || way === 2) && <>
              <h2 className={css.oneByOne}>One number on its own</h2>
              <div className={css.weightChoice}>
                <Choose label="letter" items={show.letters.map(mark)} value={row} onChange={(r) => picks.setWeight({ set: own, row: r, col: d })} />
                <Choose label="number" items={places(show.table(show.before, own)[0].length)} value={d} onChange={(to) => picks.setWeight({ set: own, row, col: to })} />
              </div>
              <Average show={show} g={g} set={own} row={row} col={d} />
            </>}
            </AverageGrids>
          </>
        ),
      }
    }),
    {
      key: 'change',
      title: say('train.change.title'),
      say: '',
      body: (
        <>
          {!show.one && <div className={css.weightChoice}><Choose label="cards" items={show.sets.map((s) => show.setName(s))} value={show.sets.indexOf(set)} onChange={(i) => picks.setWeight({ set: show.sets[i], row, col: 0 })} /></div>}
          <ChangeGrid key={set} show={show} set={set} />
          <h2 className={css.oneByOne}>One card on its own</h2>
          <div className={css.weightChoice}><Choose label="letter" items={show.letters.map(mark)} value={row} onChange={(r) => picks.setWeight({ set, row: r, col: 0 })} /></div>
          <Change show={show} set={set} row={row} />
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
