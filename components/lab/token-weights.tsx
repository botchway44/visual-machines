'use client'

import { useState } from 'react'
import { AnyModel, Files } from './files'
import { RunYourOwn } from './run-your-own'
import type { TokenModel } from '@/lib/types'
import { heat, maxAbs, num, show } from '@/lib/util'
import css from './playground.module.css'

type Props = {
  model: TokenModel
  models: TokenModel[]
  changed: boolean
  onChange: (model: TokenModel) => void
  onLoad: (model: AnyModel) => void
  onReset: () => void
  /** which table to open with */
  start?: string
}

type Sheet = { key: string; name: string; rows: number[][]; names: string[]; put: (m: TokenModel, rows: number[][]) => TokenModel }

/** Every table of weights in the machine, with a way to put a changed one back. */
function sheets(model: TokenModel): Sheet[] {
  const tokens = model.tokens.map(show)
  const size = model.cards[0].length
  const counted = (n: number) => Array.from({ length: n }, (_, i) => String(i + 1))
  const list: Sheet[] = [{ key: 'cards', name: 'Cards', rows: model.cards, names: tokens, put: (m, cards) => ({ ...m, cards }) }]
  if (model.places)
    list.push({ key: 'places', name: 'Place cards', rows: model.places, names: counted(model.window), put: (m, places) => ({ ...m, places }) })
  model.blocks.forEach((block, b) => {
    const pre = model.blocks.length > 1 ? `Block ${b + 1}: ` : ''
    const put = (m: TokenModel, part: object) => ({ ...m, blocks: m.blocks.map((x, i) => (i === b ? { ...x, ...part } : x)) })
    for (const key of ['ask', 'label', 'content'] as const)
      list.push({ key: `${b}-${key}`, name: `${pre}${key} grid`, rows: block[key], names: counted(size), put: (m, rows) => put(m, { [key]: rows }) })
    block.think?.forEach((grid, g) =>
      list.push({
        key: `${b}-think${g}`, name: `${pre}think grid ${g + 1}`, rows: grid, names: counted(grid.length),
        put: (m, rows) => put(m, { think: m.blocks[b].think!.map((x, i) => (i === g ? rows : x)) }),
      })
    )
    block.norms?.forEach((norm, k) =>
      list.push({
        key: `${b}-norm${k}`, name: `${pre}rescale before ${k ? 'thinking' : 'looking'}`, rows: [norm.scale, norm.shift], names: ['scale', 'shift'],
        put: (m, [scale, shift]) => put(m, { norms: m.blocks[b].norms!.map((x, i) => (i === k ? { scale, shift } : x)) }),
      })
    )
  })
  if (model.lastNorm)
    list.push({ key: 'lastNorm', name: 'Last rescale', rows: [model.lastNorm.scale, model.lastNorm.shift], names: ['scale', 'shift'], put: (m, [scale, shift]) => ({ ...m, lastNorm: { scale, shift } }) })
  list.push({ key: 'answers', name: 'Answer cards', rows: model.answers, names: tokens, put: (m, answers) => ({ ...m, answers }) })
  return list
}

export function TokenWeights({ model, models, changed, onChange, onLoad, onReset, start = 'cards' }: Props) {
  const [key, setKey] = useState(start)
  const [cell, setCell] = useState<[number, number] | null>(null)
  const [draft, setDraft] = useState<string | null>(null)
  const list = sheets(model)
  const sheet = list.find((s) => s.key === key) ?? list[0]
  const max = maxAbs(sheet.rows)
  const known = models.some((m) => m.id === model.id)
  const count = list.reduce((a, s) => a + s.rows.length * s.rows[0].length, 0)
  const value = cell ? sheet.rows[cell[0]]?.[cell[1]] : undefined
  const change = (v: number) =>
    onChange(sheet.put(model, sheet.rows.map((row, i) => (i === cell![0] ? row.map((x, d) => (d === cell![1] ? v : x)) : row))))

  return (
    <>
      <label className={css.field}>
        Which machine
        <select value={known ? model.id : ''} onChange={(e) => { const m = models.find((x) => x.id === e.target.value); if (m) onLoad(m) }}>
          {!known && <option value="">{model.name} (yours)</option>}
          {models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </label>
      <p className={css.note}>{model.about}</p>
      <p className={css.note}>
        {model.tokens.length} {model.unit}s · reads {model.window} · {model.cards[0].length} numbers on a card · {model.heads} head{model.heads > 1 ? 's' : ''} ·{' '}
        {model.blocks.length} block{model.blocks.length > 1 ? 's' : ''} · {count.toLocaleString('en-US')} numbers
      </p>
      <button type="button" className={css.btn} onClick={onReset} disabled={!changed}>Reset the weights</button>
      <label className={css.field}>
        Which table
        <select value={sheet.key} onChange={(e) => { setKey(e.target.value); setCell(null) }}>
          {list.map((s) => <option key={s.key} value={s.key}>{s.name} ({s.rows.length} × {s.rows[0].length})</option>)}
        </select>
      </label>
      <p className={css.note}>Press a box to change that number.</p>
      <div className={css.mapScroll} data-scroll>
        {sheet.rows.map((row, i) => (
          <div key={i} className={css.heatRow}>
            <span className={`${css.mono} ${css.rowName}`}>{sheet.names[i]}</span>
            {row.map((v, d) => (
              <button
                key={d}
                type="button"
                tabIndex={d === 0 ? 0 : -1}
                className={`${d % 8 === 7 ? css.gap : ''} ${cell?.[0] === i && cell[1] === d ? css.selected : ''}`}
                style={{ background: heat(v, max) }}
                aria-label={`row ${sheet.names[i]}, number ${d + 1}: ${num(v)}`}
                title={`${sheet.names[i]}, ${d + 1}: ${num(v, 3)}`}
                onClick={() => { setCell([i, d]); setDraft(null) }}
                onKeyDown={(e) => {
                  const to = e.key === 'ArrowRight' ? e.currentTarget.nextElementSibling : e.key === 'ArrowLeft' ? e.currentTarget.previousElementSibling : null
                  if (to) { e.preventDefault(); (to as HTMLElement).focus() }
                }}
              >
                {v < 0 ? '−' : ''}
              </button>
            ))}
          </div>
        ))}
      </div>
      {cell && value !== undefined && (
        <div className={css.field}>
          <span>Row {sheet.names[cell[0]]}, number {cell[1] + 1}: <b className={css.mono}>{num(value, 3)}</b></span>
          <input type="range" min={-Math.ceil(max + 1)} max={Math.ceil(max + 1)} step={0.05} value={value} aria-label="Weight" onChange={(e) => { setDraft(null); change(Number(e.target.value)) }} />
          <input
            type="number"
            step={0.1}
            aria-label="Weight as a number"
            value={draft ?? Number(value.toFixed(3))}
            onChange={(e) => {
              setDraft(e.target.value)
              const v = Number(e.target.value)
              if (e.target.value.trim() !== '' && Number.isFinite(v)) change(v)
            }}
          />
        </div>
      )}
      <Files model={model} onLoad={onLoad} />
      <RunYourOwn />
    </>
  )
}
