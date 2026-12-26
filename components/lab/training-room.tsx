'use client'

// Watch a card machine learn: say how many rounds, and follow the loss, what it writes and every weight.

import { useEffect, useMemo, useRef, useState } from 'react'
import { engine } from '@/lib/engine'
import type { Model } from '@/lib/types'
import { num, show, spoken } from '@/lib/util'
import css from './lab.module.css'
import { Numbers } from './parts'
import { Select } from './select'
import { Line, Round } from './train'
import { Modal } from './walk'

/** the same machine with random cards, drawn from a seed so that everyone sees the same start */
function fresh(model: Model, seed: number): Model {
  let s = seed % 2147483646 || 1
  const random = () => (s = (s * 48271) % 2147483647) / 2147483647 - 0.5
  const again = (table: number[][]) => table.map((row) => row.map(random))
  return { ...model, clue: again(model.clue), answer: model.answer && again(model.answer) }
}

/** what the machine writes, always taking its biggest share */
function writes(model: Model, start: string, count: number) {
  let text = start
  for (let i = 0; i < count; i++) text += model.alphabet[engine.forward(model, text).guess]
  return text
}

type State = { from: Model; now: Model; before: Model | null; rounds: Round[] }
const begin = (model: Model): State => ({ from: model, now: model, before: null, rounds: [] })

export function TrainingRoom({ model, start, onKeep, onClose }: {
  model: Model
  /** the text its writing begins with */
  start: string
  onKeep: (trained: Model) => void
  onClose: () => void
}) {
  const [state, setState] = useState(() => begin(model))
  const [asked, setAsked] = useState(String(model.training?.rounds ?? 100))
  const [left, setLeft] = useState(0)
  const [wrong, setWrong] = useState('')
  const [table, setTable] = useState(0)
  const [change, setChange] = useState(false)
  const [every, setEvery] = useState(false)
  const [cell, setCell] = useState<{ row: number; col: number } | null>(null)
  const current = useRef(state)
  current.current = state

  // the rounds run in short bursts, so the page stays usable and the numbers move as it learns
  useEffect(() => {
    if (left <= 0) return
    const timer = setTimeout(() => {
      try {
        let { from, now, before, rounds } = current.current
        const until = performance.now() + 60
        let done = 0
        const more: Round[] = []
        do {
          const r = engine.trainRound(now)
          if (!Number.isFinite(r.loss)) throw new Error('The numbers grew too large. Start again.')
          more.push({ loss: r.loss, right: r.right, total: r.total })
          before = now
          now = r.model
          done++
        } while (done < left && performance.now() < until)
        setState({ from, now, before, rounds: rounds.concat(more) })
        setLeft(left - done)
      } catch (e) {
        setWrong(e instanceof Error ? e.message : String(e))
        setLeft(0)
      }
    }, 30)
    return () => clearTimeout(timer)
  }, [left])

  const { from, now, before, rounds } = state
  const running = left > 0
  const go = (n: number) => { setWrong(''); if (n > 0) setLeft(Math.min(Math.round(n), 100000)) }
  const restart = (to: Model) => { setLeft(0); setWrong(''); setCell(null); setState(begin(to)) }
  const said = useMemo(() => writes(now, start, 60), [now, start])

  const names = Array.from(now.alphabet).map(show)
  const tables = now.answer ? (['clue', 'answer'] as const) : (['clue'] as const)
  const which = tables[Math.min(table, tables.length - 1)]
  const rows = now[which]!
  const then = from[which]!
  const columns = every ? rows[0].length : Math.min(8, rows[0].length)
  const every_ = Math.max(1, Math.ceil(rounds.length / 200))
  const drawn = rounds.filter((_, i) => i % every_ === 0 || i === rounds.length - 1)

  // the last round's move of one number: new = old - step × blame
  const moved = cell && before && { old: before[which]![cell.row][cell.col], new: rows[cell.row][cell.col] }

  return (
    <Modal title={`Watch ${model.name} train`} full onClose={onClose}>
      <div className={css.trainRoom}>
        <p className={css.note}>
          In one round the machine reads all its practice, works out how wrong each weight made it (the blame), and moves every weight a little:
          {' '}new = old − {now.step} × blame.
        </p>
        <div className={css.trainBar}>
          <label>Rounds <input type="number" min={1} max={100000} value={asked} onChange={(e) => setAsked(e.target.value)} /></label>
          {running
            ? <button type="button" className={css.primary} onClick={() => setLeft(0)}>Pause ({left} to go)</button>
            : <button type="button" className={css.primary} onClick={() => go(Number(asked))}>Train</button>}
          <button type="button" className={css.btn} disabled={running} onClick={() => go(1)}>One round</button>
          <button type="button" className={css.btn} onClick={() => restart(fresh(model, model.training?.seed ?? 7))}>Start from random weights</button>
          <button type="button" className={css.btn} onClick={() => restart(model)}>Start from the machine as it was</button>
        </div>
        {wrong && <p className={css.warn} role="alert">{wrong}</p>}

        <p className={css.note}>Rounds trained: <b className={css.mono}>{rounds.length}</b></p>
        {rounds.length > 0 && (
          <div className={css.trainCharts}>
            <Line values={drawn.map((r) => r.loss)} label="Loss (how wrong, lower is better)" format={(v) => num(v, 3)} />
            <Line values={drawn.map((r) => r.right / (r.total || 1))} label="Right guesses" format={(v) => `${Math.round(v * 100)}%`} />
          </div>
        )}
        <p className={css.note}>From “{start}” it writes now:</p>
        <p className={css.trainSaid}>{said}</p>

        <div className={css.trainBar}>
          {tables.length > 1 && <Select label="Table" value={table} options={['Clue cards', 'Answer cards']} onChange={(i) => { setTable(i); setCell(null) }} />}
          <Select label="Show" value={change ? 1 : 0} options={['The weights now', 'What changed since the start']} onChange={(i) => setChange(i === 1)} />
          {rows[0].length > 8 && <button type="button" className={css.btn} aria-expanded={every} onClick={() => setEvery(!every)}>{every ? 'Show 8 columns' : `Show all ${rows[0].length} columns`}</button>}
        </div>
        {moved && cell && (
          <p className={css.trainSum} aria-live="polite">
            {which === 'clue' ? 'Clue' : 'Answer'} card of {spoken(now.alphabet[cell.row])}, number {cell.col + 1}, last round:{' '}
            <b>{num(moved.old, 4)} − {now.step} × {num((moved.old - moved.new) / now.step, 4)} = {num(moved.new, 4)}</b> (old − step × blame = new)
          </p>
        )}
        {!moved && <p className={css.note}>{before ? 'Tap a number to see how the last round moved it.' : 'Train at least one round, then tap a number to see how the last round moved it.'}</p>}
        <Numbers
          rows={rows.map((row, r) => ({
            name: names[r],
            said: `${change ? 'Change to the' : 'The'} card of ${spoken(now.alphabet[r])}`,
            values: row.slice(0, columns).map((v, d) => (change ? v - then[r][d] : v)),
            open: before ? (d: number) => setCell({ row: r, col: d }) : undefined,
          }))}
        />

        <div className={css.trainBar}>
          <button type="button" className={css.primary} disabled={running || now === model} onClick={() => onKeep(now)}>Use these weights on the screen</button>
        </div>
      </div>
    </Modal>
  )
}
