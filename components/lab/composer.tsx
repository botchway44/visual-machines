'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { count } from '@/lib/engine'
import type { Forward, Model } from '@/lib/types'
import { Clue, num, percent, show, spoken, tidy } from '@/lib/util'
import css from './playground.module.css'

export type WriteMode = 'top' | 'draw'

type Props = {
  model: Model
  text: string
  clue: Clue
  forward: Forward
  writing: boolean
  mode: WriteMode
  drawn: { number: number; ch: string } | null
  hover: number | null
  onText: (text: string) => void
  onAccept: (letter: number) => void
  onWriting: (on: boolean) => void
  onMode: (mode: WriteMode) => void
  onHover: (letter: number | null) => void
}

export function Composer(p: Props) {
  const { model, text, clue, forward, hover } = p
  const [all, setAll] = useState(false)
  const scroller = useRef<HTMLDivElement>(null)

  const ranked = useMemo(
    () => forward.shares.map((share, i) => ({ i, share, score: forward.scores[i] })).sort((a, b) => b.share - a.share),
    [forward]
  )
  const next = model.alphabet[forward.guess]
  const counted = useMemo(() => count(model, clue.letters), [model, clue.letters])
  const chars = Array.from(text)
  const clueShown = Array.from(clue.letters).map(show).join('')

  // Keep the end of a long text in view, unless somebody is editing further up.
  useEffect(() => {
    const box = scroller.current
    const area = box?.querySelector('textarea')
    if (box && area && (p.writing || document.activeElement !== area || area.selectionStart >= area.value.length - 1))
      box.scrollTop = box.scrollHeight
  }, [text, p.writing])

  return (
    <section className={css.composer} aria-label="Write and predict">
      <label htmlFor="pg-text" className={css.label}>
        Type here. The machine guesses the next letter.
      </label>
      <div className={css.writeBox} ref={scroller}>
       <div className={css.writeInner}>
        <div className={css.mirror} aria-hidden="true">
          {chars.map((ch, i) => (clue.used.has(i) ? <span key={i} className={css.boxed}>{ch}</span> : ch))}
          {p.writing ? null : <span className={css.ghost}>{show(next)}</span>}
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
          placeholder=""
          onChange={(e) => {
            p.onWriting(false)
            p.onText(tidy(model, e.target.value))
          }}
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
        <kbd>Enter</kbd> adds the grey letter. <kbd>Shift</kbd> + <kbd>Enter</kbd> makes a new line. ␣ means a space, ⏎ a new line.
        The boxed letters are the ones the machine reads (the last {model.context}).
      </p>

      {clue.typed < model.context && (
        <p className={css.note}>
          {clue.typed === 0
            ? `${text ? 'There is no letter here that the machine knows' : 'Nothing typed yet'}, so it starts from ${model.alphabet.includes(' ') ? 'a space' : 'its first letter'}.`
            : model.pooling === 'join'
              ? `This machine has ${model.context} places. You typed ${clue.typed}, so the empty places in front get a space as filler (shown faded below).`
              : `The machine can read ${model.context} letters. You typed ${clue.typed}, so it averages only those.`}
        </p>
      )}
      <div aria-live="polite">
        {clue.unknown.length > 0 && (
          <p className={css.warn}>
            <strong>This machine has no card for {clue.unknown.map((c) => `'${show(c)}'`).join(', ')}.</strong> It skips it when reading. The letters it knows:{' '}
            <span className={css.mono}>{Array.from(model.alphabet).map(show).join(' ')}</span>
          </p>
        )}
      </div>

      <h2 className={css.h2}>Next letter</h2>
      <ol className={css.nextList}>
        {(all ? ranked : ranked.slice(0, 5)).map(({ i, share, score }) => (
          <li key={i}>
            <button
              type="button"
              className={`${css.nextRow} ${hover === i ? css.lit : ''}`}
              onClick={() => p.onAccept(i)}
              onMouseEnter={() => p.onHover(i)}
              onMouseLeave={() => p.onHover(null)}
              onFocus={() => p.onHover(i)}
              onBlur={() => p.onHover(null)}
              aria-label={`Add ${spoken(model.alphabet[i])}. Share ${percent(share)}, score ${num(score)}`}
            >
              <span className={css.nextCh}>{show(model.alphabet[i])}</span>
              <span className={css.bar}>
                <span style={{ width: `${(share * 100).toFixed(2)}%` }} />
              </span>
              <span className={css.nextPct}>{percent(share)}</span>
              <span className={css.nextScore}>score {num(score)}</span>
            </button>
          </li>
        ))}
      </ol>
      {ranked.length > 5 && (
        <button type="button" className={css.link} aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'Show only the top 5' : `Show all ${ranked.length} letters`}
        </button>
      )}

      <div className={css.writeRow}>
        <button type="button" className={css.primary} aria-pressed={p.writing} onClick={() => p.onWriting(!p.writing)}>
          {p.writing ? '❚❚ Pause' : '▶ Write more'}
        </button>
        <fieldset className={css.modes}>
          <legend className={css.srOnly}>How to pick each letter</legend>
          {(['top', 'draw'] as const).map((mode) => (
            <label key={mode}>
              <input type="radio" name="pg-mode" checked={p.mode === mode} onChange={() => p.onMode(mode)} />
              {mode === 'top' ? 'always the biggest share' : 'draw by share'}
            </label>
          ))}
        </fieldset>
        <button type="button" className={css.btn} disabled={!text} onClick={() => { p.onWriting(false); p.onText('') }}>
          Clear
        </button>
      </div>
      {p.mode === 'draw' && (
        <p className={css.note}>
          {p.drawn ? (
            <>Number drawn: <b className={css.mono}>{p.drawn.number.toFixed(3)}</b> (between 0 and 1). Adding up the shares letter by letter, we pass it at <b className={css.mono}>{show(p.drawn.ch)}</b>.</>
          ) : (
            'We draw a number between 0 and 1. A letter with a big share covers more of that line, so it wins more often.'
          )}
        </p>
      )}

      {(model.text || model.questions) && clue.typed > 0 && (
        <p className={css.note}>
          <strong>What the practice {model.questions ? 'questions say' : 'text says'}.</strong>{' '}
          {counted.total ? (
            <>After <span className={css.mono}>{clueShown}</span>: {counted.counts.slice(0, 5).map((c) => `${show(c.letter)} ${c.count}× (${percent(c.share)})`).join(', ')}, out of {counted.total}.</>
          ) : (
            <><span className={css.mono}>{clueShown}</span> is never there. The machine still has to guess.</>
          )}
        </p>
      )}
    </section>
  )
}
