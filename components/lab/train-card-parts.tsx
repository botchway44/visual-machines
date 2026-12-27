'use client'

// One round of training a card machine, step by step: the question, the guess, how wrong, the blame back, the
// change, and the guess again.

import { ReactNode } from 'react'
import { engine } from '@/lib/engine'
import { CardSetName, CardShow, fmt } from '@/lib/train-show'
import { num, percent, show as mark, spoken } from '@/lib/util'
import { wording } from '@/lib/wording'
import defaults from '@/lib/wording/cards.json'
import { Multiply, poolGroups, sweepMs } from './multiply'
import { ScoreFan } from './score-fan'
import { AverageGrids } from './average-grid'
import { Product } from './product'
import { AgainSteps, ChangeSteps, WayTwoSteps } from './steps'
import { Numbers, Shares } from './parts'
import { Wires } from './stage'
import { CalcView, Choose, Each, places, Small, TURN } from './train-bits'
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

const upTo = (n: number) => Array.from({ length: n }, (_, i) => i)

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

  /** which question is being worked out, and the way to another one */
  const which = (
    <div className={css.choose}>
      <span>question</span>
      <button type="button" className={css.btn} aria-label="Question before" onClick={() => picks.setG((g + many - 1) % many)}>‹</button>
      <select className={css.speed} aria-label="Which question" value={g} onChange={(e) => picks.setG(Number(e.target.value))}>
        {show.questions.slice(from, from + LISTED).map((_, k) => <option key={from + k} value={from + k}>{from + k + 1}. {show.titleOf(from + k)}</option>)}
      </select>
      <button type="button" className={css.btn} aria-label="Next question" onClick={() => picks.setG((g + 1) % many)}>›</button>
    </div>
  )
  // every step that works on one question can change it where it stands
  const ofOne = ['cards', 'scores', 'shares', 'loss', 'letter-blame', 'way1', 'way2', 'again']

  /** play shows the first few of a row of sums */
  const few = (n: number) => Math.min(3, n)

  const parts: Part[] = [
    {
      key: 'question',
      title: say('train.question.title'),
      say: say(`train.question.say${show.total === 1 ? '.one' : ''}`),
      body: (
        <>
          {which}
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
      say: '',
      body: (
        <Product
          down={{ name: 'blame', from: say('train.blame.title'), labels: ofLetters.map(String), values: q.blame }}
          across={{ name: 'pool', from: say(`train.cards.title.${how}`), labels: q.pool.map((_, d) => `${d + 1}`), values: q.pool }}
          result={one ? 'blame for every card' : 'blame for every answer card'}
        />
      ),
    },
    {
      key: 'way2',
      title: say(`train.way2.title${one ? '.one' : ''}`),
      wait: 2 * TURN,
      say: '',
      body: <WayTwoSteps key={g} show={show} g={g} blameStep={say('train.blame.title')} cardsName="the cards as this round began" />,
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
            <AverageGrids key={g} show={show} g={g} start={col} way={way} blameStep={say('train.blame.title')} poolStep={say(`train.cards.title.${how}`)} way2Step={say(`train.way2.title${show.one ? '.one' : ''}`)}>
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
          <ChangeSteps key={set} show={show} set={set} averageStep={say(set === 'answer' && !show.one ? 'train.average.title' : 'train.average2.title')} />
          <h2 className={css.oneByOne}>One card on its own</h2>
          <div className={css.weightChoice}><Choose label="letter" items={show.letters.map(mark)} value={row} onChange={(r) => picks.setWeight({ set, row: r, col: 0 })} /></div>
          <Change show={show} set={set} row={row} />
        </>
      ),
    },
    {
      key: 'again',
      title: say('train.again.title'),
      say: '',
      body: (
        <>
          <AgainSteps key={g} show={show} g={g} changeStep={say('train.change.title')} />
          {lossAfter(show, g) > q.loss && <p className={css.note}>{say('train.again.worse')}</p>}
          <p className={css.note}>What it writes now:</p>
          <p className={css.trainSaid}>{writes(show.after)}</p>
        </>
      ),
    },
  ]
  return many > 1 ? parts.map((p) => (ofOne.includes(p.key) ? { ...p, body: <>{which}{p.body}</> } : p)) : parts
}

/** the loss of one question with the new weights */
export function lossAfter(show: CardShow, g: number) {
  const { clue, y } = show.questions[g]
  return -Math.log(engine.forward(show.after, clue).shares[y])
}
