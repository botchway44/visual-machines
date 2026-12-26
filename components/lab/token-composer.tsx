'use client'

import { ReactNode, useEffect, useRef, useState } from 'react'
import { idOf } from '@/lib/tokens'
import type { TokenForward } from '@/lib/tokens'
import type { TokenModel } from '@/lib/types'
import { num, percent, show, spoken } from '@/lib/util'
import css from './playground.module.css'

type Props = {
  model: TokenModel
  text: string
  clue: { ids: number[]; unknown: string[]; typed: number }
  forward: TokenForward
  writing: boolean
  mode: 'top' | 'draw'
  onText: (text: string) => void
  onAccept: (id: number) => void
  onWriting: (on: boolean) => void
  onMode: (mode: 'top' | 'draw') => void
}

/** The typed text again, with a box around the letters or words the machine reads. */
export function boxed(model: TokenModel, text: string): ReactNode[] {
  const found: [number, number][] = []
  const each = model.unit === 'word' ? /[A-Za-z]+|[^\sA-Za-z]/g : /[\s\S]/g
  for (let m = each.exec(text); m; m = each.exec(text)) if (idOf(model, m[0]) >= 0) found.push([m.index, m.index + m[0].length])
  const out: ReactNode[] = []
  let at = 0
  for (const [from, to] of found.slice(-model.window)) {
    out.push(text.slice(at, from), <span key={from} className={css.boxed}>{text.slice(from, to)}</span>)
    at = to
  }
  out.push(text.slice(at))
  return out
}

export function TokenComposer(p: Props) {
  const { model, text, clue, forward } = p
  const [all, setAll] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)
  const word = model.unit
  const ranked = forward.shares.map((share, i) => ({ i, share, score: forward.scores[i] })).sort((a, b) => b.share - a.share)
  const next = model.tokens[forward.guess]
  const ghost = word === 'word' ? `${text && !/\s$/.test(text) ? ' ' : ''}${next}` : show(next)

  useEffect(() => {
    const box = scroller.current
    const area = box?.querySelector('textarea')
    if (box && area && (p.writing || document.activeElement !== area || area.selectionStart >= area.value.length - 1))
      box.scrollTop = box.scrollHeight
  }, [text, p.writing])

  return (
    <section className={css.composer} aria-label="Write and predict">
      <label htmlFor="pg-text" className={css.label}>
        Type here. The machine guesses the next {word}.
      </label>
      <div className={css.writeBox} ref={scroller}>
        <div className={css.writeInner}>
          <div className={css.mirror} aria-hidden="true">
            {boxed(model, text)}
            {p.writing ? null : <span className={css.ghost}>{ghost}</span>}
            {'\u200b'}
          </div>
          <textarea
            id="pg-text"
            className={css.textarea}
            value={text}
            rows={2}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            aria-describedby="pg-hint"
            onChange={(e) => p.onText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                p.onAccept(forward.guess)
              }
            }}
          />
        </div>
      </div>
      <p id="pg-hint" className={css.hint}>
        <kbd>Enter</kbd> adds the grey {word}. The boxed {word}s are the ones the machine reads (at most the last {model.window}).
      </p>
      {clue.typed === 0 && (
        <p className={css.note}>{text ? `There is no ${word} here that the machine knows` : 'Nothing typed yet'}, so it starts from {spoken(model.tokens[clue.ids[0]])}.</p>
      )}
      <div aria-live="polite">
        {clue.unknown.length > 0 && (
          <p className={css.warn}>
            <strong>This machine has no card for {clue.unknown.slice(0, 8).map((c) => `'${show(c)}'`).join(', ')}.</strong> It skips it when reading. The {word}s it knows:{' '}
            <span className={css.mono}>{model.tokens.map(show).join(' ')}</span>
          </p>
        )}
      </div>

      <h2 className={css.h2}>Next {word}</h2>
      <ol className={css.nextList}>
        {(all ? ranked : ranked.slice(0, 5)).map(({ i, share, score }) => (
          <li key={i}>
            <button type="button" className={`${css.nextRow} ${word === 'word' ? css.wordRow : ''}`} onClick={() => p.onAccept(i)} aria-label={`Add ${spoken(model.tokens[i])}. Share ${percent(share)}, score ${num(score)}`}>
              <span className={css.nextCh}>{show(model.tokens[i])}</span>
              <span className={css.bar}><span style={{ width: `${(share * 100).toFixed(2)}%` }} /></span>
              <span className={css.nextPct}>{percent(share)}</span>
              <span className={css.nextScore}>score {num(score)}</span>
            </button>
          </li>
        ))}
      </ol>
      {ranked.length > 5 && (
        <button type="button" className={css.link} aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Show only the top 5' : `Show all ${ranked.length} ${word}s`}
        </button>
      )}

      <div className={css.writeRow}>
        <button type="button" className={css.primary} aria-pressed={p.writing} onClick={() => p.onWriting(!p.writing)}>
          {p.writing ? '❚❚ Pause' : '▶ Write more'}
        </button>
        <fieldset className={css.modes}>
          <legend className={css.srOnly}>How to pick each {word}</legend>
          {(['top', 'draw'] as const).map((mode) => (
            <label key={mode}>
              <input type="radio" name="pg-mode" checked={p.mode === mode} onChange={() => p.onMode(mode)} />
              {mode === 'top' ? 'always the biggest share' : 'draw by share'}
            </label>
          ))}
        </fieldset>
        <button type="button" className={css.btn} disabled={!text} onClick={() => p.onText('')}>Clear</button>
      </div>
    </section>
  )
}
