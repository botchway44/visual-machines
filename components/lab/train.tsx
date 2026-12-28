import css from './lab.module.css'
import { num } from '@/lib/util'
import type { Model } from '@/lib/types'

export type Round = { loss: number; right: number; total: number }

type Props = {
  model: Model
  rounds: Round[]
  training: boolean
  error: string
  onTraining: (on: boolean) => void
  onOne: () => void
}

export function Line({ values, label, format }: { values: number[]; label: string; format: (v: number) => string }) {
  const max = Math.max(...values, 1e-9)
  const points = values.map((v, i) => `${(i / Math.max(1, values.length - 1)) * 100},${38 - (v / max) * 36}`).join(' ')
  return (
    <figure className={css.chart}>
      <figcaption>
        {label}: <b className={css.mono}>{format(values[values.length - 1])}</b>
      </figcaption>
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label={`${label}: from ${format(values[0])} to ${format(values[values.length - 1])}`}>
        <polyline points={points} />
      </svg>
    </figure>
  )
}

export function Train({ model, rounds, training, error, onTraining, onOne }: Props) {
  const able = !!(model.questions?.length || (model.text && model.text.length > model.context))
  if (!able) return <p className={css.note}>These weights came without practice text, so they cannot be trained.</p>
  // Draw at most 200 points.
  const every = Math.max(1, Math.ceil(rounds.length / 200))
  const drawn = rounds.filter((_, i) => i % every === 0 || i === rounds.length - 1)
  return (
    <>
      <p className={css.note}>
        In one round the machine reads all its practice {model.questions?.length ? 'questions' : 'text'}, averages the blame, and changes every number (weight) a little against it. Watch the cards change.
      </p>
      <div className={css.writeRow}>
        <button type="button" className={css.primary} aria-pressed={training} onClick={() => onTraining(!training)}>
          {training ? '❚❚ Pause' : '▶ Train'}
        </button>
        <button type="button" className={css.btn} disabled={training} onClick={onOne}>One round</button>
      </div>
      {error && <p className={css.warn} role="alert">{error}</p>}
      {rounds.length > 0 && (
        <>
          <p className={css.note}>Rounds trained here: <b className={css.mono}>{rounds.length}</b></p>
          <Line values={drawn.map((r) => r.loss)} label="Loss (cross-entropy), lower is better" format={(v) => num(v, 3)} />
          <Line values={drawn.map((r) => r.right / (r.total || 1))} label="Right guesses" format={(v) => `${Math.round(v * 100)}%`} />
        </>
      )}
    </>
  )
}
