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
import { AverageLayouts } from './average-step'
import { Product } from './product'
import { AgainSteps, ChangeSteps, WayTwoSteps } from './steps'
import { Numbers, Shares } from './parts'
import { Wires } from './stage'
import { CalcView, Choose, Each, places, Small, TURN } from './train-bits'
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

const upTo = (n: number) => Array.from({ length: n }, (_, i) => i)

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
  const { set, row } = picks.weight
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
          result={one ? 'this question’s blame for every card, as an answer' : 'this question’s blame for every answer card'}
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
    {
      key: 'average',
      title: say('train.average.title'),
      wait: 2 * TURN,
      say: '',
      body: (
        <>
          {!show.one && <div className={css.weightChoice}><Choose label="cards" items={show.sets.map((s) => show.setName(s))} value={show.sets.indexOf(set)} onChange={(i) => picks.setWeight({ set: show.sets[i], row, col: 0 })} /></div>}
          <AverageLayouts key={set} show={show} g={g} set={set} blameStep={say('train.blame.title')} from={say(set === 'answer' && !show.one ? `train.way1.title` : `train.way2.title${show.one ? '.one' : ''}`)} />
        </>
      ),
    },
    {
      key: 'change',
      title: say('train.change.title'),
      say: '',
      body: (
        <>
          {!show.one && <div className={css.weightChoice}><Choose label="cards" items={show.sets.map((s) => show.setName(s))} value={show.sets.indexOf(set)} onChange={(i) => picks.setWeight({ set: show.sets[i], row, col: 0 })} /></div>}
          <ChangeSteps key={set} show={show} set={set} averageStep={say('train.average.title')} />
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
  const inLoop = ['cards', 'scores', 'shares', 'loss', 'letter-blame', 'way1', 'way2']
  const strip = (key: string) => (
    <p className={css.loop} aria-label="Where we are in the round">
      <span data-on={inLoop.includes(key) || undefined}>for each question: guess → loss → blame</span> → <span data-on={key === 'average' || undefined}>average</span> → <span data-on={key === 'change' || undefined}>change</span>
    </p>
  )
  return parts.map((p) => {
    if (p.key === 'question' || p.key === 'again') return many > 1 && ofOne.includes(p.key) ? { ...p, body: <>{which}{p.body}</> } : p
    return { ...p, body: <>{strip(p.key)}{many > 1 && ofOne.includes(p.key) && which}{p.body}</> }
  })
}

/** the loss of one question with the new weights */
export function lossAfter(show: CardShow, g: number) {
  const { clue, y } = show.questions[g]
  return -Math.log(engine.forward(show.after, clue).shares[y])
}
