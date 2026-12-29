'use client'

import { CardName, useUnit } from './card-name'
import { ReactNode, useState } from 'react'
import { engine } from '@/lib/engine'
import { CardSetName, CardShow, fmt } from '@/lib/train-show'
import { num, percent } from '@/lib/util'
import { GridFilter, useShown } from './more'
import css from './lab.module.css'

/* Every step is read the same way: first what goes in, each grid saying which step worked it out, then what is
 * done with it, and only then what comes out. */

const upTo = (n: number) => Array.from({ length: n }, (_, i) => i)
/** a negative number in a sum wears brackets */
export const br = (v: number) => (v < 0 ? `(${fmt(v)})` : fmt(v))

type Box = { sum?: ReactNode; value: ReactNode; out?: boolean }
/** the place pointed at, which lights in every grid that has it: a row, a column, or one box */
type At = { j?: number; d?: number } | undefined

export function Matrix({ name, from, rows, cols, cell, at, point, foot }: {
  name: ReactNode
  from?: string
  /** the row's own number, for lighting it, and its name */
  rows: { j?: number; label: ReactNode }[]
  cols: { d?: number; label: ReactNode }[]
  cell: (row: number, col: number) => Box
  at?: At
  point?: (at: At) => void
  /** a row under the others: what the columns add up to */
  foot?: { label: ReactNode; cell: (col: number) => Box; adding?: string; others?: { label: ReactNode; cell: (col: number) => Box } }
}) {
  const lit = (j?: number, d?: number) => at && (at.j === undefined || j === undefined || at.j === j) && (at.d === undefined || d === undefined || at.d === d) && ((at.j !== undefined && j !== undefined) || (at.d !== undefined && d !== undefined))
  const box = (b: Box) => <>{b.sum !== undefined && <span>{b.sum}</span>}<b>{b.sum !== undefined && '= '}{b.value}</b></>
  return (
    <table className={css.avgGrid}>
      <caption><b>{name}</b> ={from && <small>from “{from}”</small>}</caption>
      <thead><tr><th aria-label="row" />{cols.map((c, i) => <th key={i} scope="col">{c.label}</th>)}</tr></thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            <th scope="row">{r.label}</th>
            {cols.map((c, k) => {
              const b = cell(i, k)
              return <td key={k} className={b.out ? css.gridResult : undefined} data-over={lit(r.j, c.d) || undefined} onMouseEnter={() => point?.({ j: r.j, d: c.d })} onClick={() => point?.({ j: r.j, d: c.d })} onMouseLeave={() => point?.(undefined)}>{box(b)}</td>
            })}
          </tr>
        ))}
        {foot?.others && (
          <tr>
            <th scope="row">{foot.others.label}</th>
            {cols.map((c, k) => <td key={k}>{box(foot.others!.cell(k))}</td>)}
          </tr>
        )}
        {foot?.adding && <tr className={css.addRow}><th aria-label="add" scope="row">+</th><td colSpan={cols.length}>{foot.adding}</td></tr>}
        {foot && (
          <tr>
            <th scope="row">{foot.label}</th>
            {cols.map((c, k) => <td key={k} className={css.gridResult} data-over={(at && at.d !== undefined && at.d === c.d) || undefined}>{box(foot.cell(k))}</td>)}
          </tr>
        )}
      </tbody>
    </table>
  )
}

/** grids that stand side by side, with a sign between them if one belongs there; wide ones scroll */
export function Line({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return <div className={css.scrollX} tabIndex={0} data-scroll="" role="group" aria-label={label}><div className={wide ? `${css.gridSum} ${css.gridWide}` : css.gridSum}>{children}</div></div>
}

/** the operation, standing between the grids it joins, or between one line of grids and the next */
export function Sign({ op, how, down }: { op: string; how?: string; down?: boolean }) {
  return <p className={down ? `${css.sign} ${css.signDown}` : css.sign}><b>{op}</b>{how && <span>{how}</span>}</p>
}

/** Way 2: the blame goes back through the pool to the cards of the clue. */
export function WayTwoSteps({ show, g, blameStep, cardsName }: { show: CardShow; g: number; blameStep: string; cardsName: string }) {
  const q = show.question(g)
  const { letters, size, join } = show
  const { one: unit, many: units } = useUnit()
  const [at, point] = useState<At>()
  const down = useShown(letters.length, 6)
  const across = useShown(q.poolBlame.length, 4, 1)
  const js = upTo(down.n), ds = upTo(across.n)
  const hidden = upTo(letters.length).slice(down.n)
  const added = (of: number[], d: number) => of.reduce((sum, j) => sum + q.blame[j] * show.answers[j][d], 0)
  const rows = js.map((j) => ({ j, label: <CardName t={letters[j]} /> }))
  const cols = ds.map((d) => ({ d, label: d + 1 }))
  const one = show.one ? 'card' : 'answer card'
  const places = upTo(q.ids.length)
  const clue = Array.from(new Set(q.ids))
  const n = q.ids.length
  const numbers = upTo(size).slice(0, join ? Math.min(size, across.n) : undefined)
  return (
    <section className={css.block}>
      <GridFilter rows={down} rowName={units} cols={across} colName="numbers" />
      <Line wide label="Blame and the answer cards, which go in">
        <Matrix name="blame" from={blameStep} rows={rows} cols={[{ label: '' }]} at={at} point={point} cell={(j) => ({ value: fmt(q.blame[j]) })} />
        <Sign op="×" how="row by row" />
        <Matrix name={`${one}s`} from={cardsName} rows={rows} cols={cols} at={at} point={point} cell={(j, d) => ({ value: fmt(show.answers[j][d]) })} />
      </Line>
      <Sign down op="↓" how={`each ${unit}’s blame × every number on its card`} />
      <Line label={`Each ${unit}’s blame times its card, added down each column`}>
        <Matrix name={`blame × ${one}s, added down`} rows={rows} cols={cols} at={at} point={point}
          cell={(j, d) => ({ sum: <>{br(q.blame[j])} × {br(show.answers[j][d])}</>, value: fmt(q.blame[j] * show.answers[j][d]) })}
          foot={{
            label: 'sum = pool blame', adding: 'add each column, top to bottom', cell: (d) => ({ value: fmt(q.poolBlame[d]) }),
            others: hidden.length ? { label: `the other ${hidden.length}`, cell: (d) => ({ value: fmt(added(hidden, d)) }) } : undefined,
          }} />
      </Line>
      <p className={css.written}>pool blame 1 = column 1 added = {js.map((j, i) => <span key={j}>{i > 0 && ' + '}{br(q.blame[j] * show.answers[j][0])}</span>)}{hidden.length > 0 && <> + {br(added(hidden, 0))}</>} = <b>{fmt(q.poolBlame[0])}</b></p>
      <Sign down op="↓" how={join ? 'cut the pool blame back into the cards' : 'share the pool blame between the cards'} />
      {join ? (
        <Line label="The pool blame, cut back into the cards of the clue">
          <Matrix name="pool blame, cut back into the cards of the clue" rows={places.map((p) => ({ label: <><CardName t={letters[q.ids[p]]} /><small> {unit} {p + 1}</small></> }))} cols={numbers.map((d) => ({ label: d + 1 }))}
            cell={(p, d) => ({ sum: `pool blame ${p * size + d + 1}`, value: fmt(q.poolBlame[p * size + d]), out: true })} />
        </Line>
      ) : (
        <Line label="The pool blame, shared between the cards of the clue">
          <Matrix name="pool blame, shared between the cards of the clue" rows={clue.map((id) => ({ label: <CardName t={letters[id]} /> }))} cols={cols}
            cell={(i, d) => {
              const times = q.ids.filter((id) => id === clue[i]).length
              return { sum: <>{br(q.poolBlame[d])} ÷ {n}{times > 1 && <> × {times}</>}</>, value: fmt((q.poolBlame[d] / n) * times), out: true }
            }} />
        </Line>
      )}
      <Sign down op={show.one ? '+' : '↓'} how={show.one ? 'add what each card got as an answer (Way 1)' : `put it on each ${unit}’s card; a ${unit} not in the clue gets 0`} />
      <Line label="This question’s blame for every card, finished">
        <Matrix name={show.one ? 'this question’s blame for every card' : 'this question’s blame for every clue card'} rows={rows} cols={cols} at={at} point={point}
          cell={(j, d) => {
            const part = show.parts(g, 'clue', j, d)
            return show.one
              ? { sum: <>{fmt(part.way1)} + {br(part.way2)}</>, value: fmt(part.way1 + part.way2), out: true }
              : { value: fmt(part.way2), out: true }
          }} />
      </Line>
    </section>
  )
}

/** The change: the old numbers and the average blame, then what is taken away, then the new numbers. */
export function ChangeSteps({ show, set, averageStep }: { show: CardShow; set: CardSetName; averageStep: string }) {
  const old = show.table(show.before, set)
  const after = show.table(show.after, set)
  const step = show.before.step
  const [at, point] = useState<At>()
  const { many: units } = useUnit()
  const down = useShown(show.letters.length, 6)
  const across = useShown(old[0].length, 2, 1)
  const rows = upTo(down.n).map((j) => ({ j, label: <CardName t={show.letters[j]} /> }))
  const cols = upTo(across.n).map((d) => ({ d, label: d + 1 }))
  const blame = (j: number, d: number) => show.weightBlame(set, j, d)
  const name = `${show.setName(set)}s`
  return (
    <section className={css.block}>
      <GridFilter rows={down} rowName={units} cols={across} colName="numbers" />
      <Line label="The old numbers, the average blame and the step size, which go in">
        <Matrix name={`old ${name}`} from="the cards as this round began" rows={rows} cols={cols} at={at} point={point} cell={(j, d) => ({ value: fmt(old[j][d]) })} />
        <Matrix name="average blame" from={averageStep} rows={rows} cols={cols} at={at} point={point} cell={(j, d) => ({ value: fmt(blame(j, d)) })} />
        <Matrix name="step size" from="the machine’s settings" rows={[{ label: '' }]} cols={[{ label: '' }]} cell={() => ({ value: step })} />
      </Line>
      <Line label="Step size times average blame">
        <Matrix name="step size × average blame" rows={rows} cols={cols} at={at} point={point} cell={(j, d) => ({ sum: <>{step} × {br(blame(j, d))}</>, value: fmt(step * blame(j, d)) })} />
      </Line>
      <Line label="Old numbers minus that gives the new numbers">
        <Matrix name={`old ${name} − that = new ${name}`} rows={rows} cols={cols} at={at} point={point}
          cell={(j, d) => ({ sum: <>{br(old[j][d])} − {br(step * blame(j, d))}</>, value: <>{fmt(after[j][d])} {after[j][d] > old[j][d] ? '↑' : after[j][d] < old[j][d] ? '↓' : ''}</>, out: true })} />
      </Line>
    </section>
  )
}

/** The same question with the new numbers: the new pool and cards, their scores, the shares, the loss. */
export function AgainSteps({ show, g, changeStep }: { show: CardShow; g: number; changeStep: string }) {
  const q = show.question(g)
  const now = engine.forward(show.after, q.clue)
  const answers = show.table(show.after, show.one ? 'clue' : 'answer')
  const [at, point] = useState<At>()
  const down = useShown(show.letters.length, 6)
  const across = useShown(now.pool.length, 4, 1)
  // the right letter is always among those shown
  const js = [...upTo(down.n), ...(q.y >= down.n ? [q.y] : [])]
  const rows = js.map((j) => ({ j, label: <CardName t={show.letters[j]} /> }))
  const cols = upTo(across.n).map((d) => ({ d, label: d + 1 }))
  const one = show.one ? 'card' : 'answer card'
  const lossNow = -Math.log(now.shares[q.y])
  const { many: units } = useUnit()
  return (
    <section className={css.block}>
      <GridFilter rows={down} rowName={units} cols={across} colName="numbers" />
      <Line label="The new pool and the new cards, which go in">
        <Matrix name="new pool" from="the new cards of the clue" rows={[{ label: 'pool' }]} cols={cols} at={at} point={point} cell={(_, d) => ({ value: fmt(now.pool[d]) })} />
        <Matrix name={`new ${one}s`} from={changeStep} rows={rows} cols={cols} at={at} point={point} cell={(i, d) => ({ value: fmt(answers[js[i]][d]) })} />
      </Line>
      <Line label="Pool times card, added across, is the score">
        <Matrix name={`pool × ${one}s`} rows={rows} cols={cols} at={at} point={point} cell={(i, d) => ({ sum: <>{br(now.pool[d])} × {br(answers[js[i]][d])}</>, value: fmt(now.pool[d] * answers[js[i]][d]) })} />
        <Matrix name="score, all added" rows={rows} cols={[{ label: '' }]} at={at} point={point} cell={(i) => ({ value: fmt(now.scores[js[i]]), out: true })} />
      </Line>
      {now.pool.length > across.n && <p className={css.note}>Each score adds all {now.pool.length} places, also those not shown here.</p>}
      <Line label="Shares before and after">
        <Matrix name="share, before and after" rows={rows} cols={[{ label: 'before' }, { label: 'after' }]} at={at} point={point}
          cell={(i, k) => ({ value: percent(k ? now.shares[js[i]] : q.shares[js[i]]), out: k === 1 })} />
      </Line>
      <Line label="The loss before and after">
        <Matrix name={<>loss = −ln(share of <CardName t={show.letters[q.y]} />)</>} rows={[{ label: <CardName t={show.letters[q.y]} /> }]} cols={[{ label: 'before' }, { label: 'after' }]}
          cell={(_, k) => ({ sum: <>−ln({num(k ? now.shares[q.y] : q.shares[q.y], 5)})</>, value: num(k ? lossNow : q.loss, 4), out: k === 1 })} />
      </Line>
    </section>
  )
}
