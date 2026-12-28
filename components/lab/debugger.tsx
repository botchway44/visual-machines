'use client'

import { CardName } from './card-name'
import { KeyboardEvent, useEffect, useRef, useState } from 'react'
import { chipOf, Node, path } from '@/lib/debug-tree'
import { Tex } from './tex'
import type { Step, Value } from '@/lib/types'
import type { DebuggerState } from './use-debugger'
import { num, percent, show, spoken } from '@/lib/util'
import css from './lab.module.css'

const PHASES: Record<Step['phase'], { name: string; usual: string }> = {
  ids: { name: 'IDs', usual: 'token IDs' },
  cards: { name: 'Cards', usual: 'embeddings' },
  look: { name: 'Look', usual: 'attention' },
  think: { name: 'Think', usual: 'feed-forward step' },
  // averaged or joined embeddings: the step's own words say which
  pool: { name: 'Pool', usual: '' },
  scores: { name: 'Scores', usual: 'logits' },
  shares: { name: 'Shares', usual: 'softmax' },
  guess: { name: 'Guess', usual: 'argmax' },
  loss: { name: 'How wrong', usual: 'cross-entropy loss' },
  blame: { name: 'Blame', usual: 'gradient' },
  update: { name: 'Change', usual: 'gradient descent step' },
}

export type Change = { before: number; after: number; kept: boolean }

type Props = {
  /** every letter or word the machine knows, in card order */
  vocab: string[]
  /** what each is called on screen, when that is not the letter itself */
  names?: string[]
  dbg: DebuggerState
  open: boolean
  /** for models with a few practice questions: step through one whole training round instead */
  round: { on: boolean; toggle: () => void } | null
  guess: number
  answer: string | null
  change: Change | null
  /** what picking the right answer will show */
  pickNote?: string
  onOpen: () => void
  onClose: () => void
  onAnswer: (answer: string | null) => void
  onKeep: () => void
  onUndo: () => void
}

export function Debugger(p: Props) {
  const { dbg, vocab } = p
  const names = p.names ?? vocab
  const nameOf = (ch: string) => names[vocab.indexOf(ch)] ?? ch
  const outline = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const box = outline.current
    const row = box?.querySelector<HTMLElement>('[aria-current="step"]')
    if (box && row) box.scrollTop = row.offsetTop - box.clientHeight / 2
  }, [dbg.index])

  const step = dbg.node?.step
  const roots = dbg.nodes.filter((n) => n.parent === null)
  // one button for every phase, or for every name of its own ("Look 2")
  const phases = roots.reduce<string[]>((list, n) => (list.includes(chipOf(n.step)) ? list : [...list, chipOf(n.step)]), [])
  const phaseName = (key: string) => PHASES[key as Step['phase']]?.name ?? key
  const whole = !!p.round?.on
  const top = dbg.node ? path(dbg.nodes, dbg.index)[0] : null

  const movePhase = (by: number) => {
    if (!top) return
    if (whole) {
      const to = roots[roots.indexOf(top) + by]
      if (to) dbg.go(to.index)
    } else {
      const to = phases[phases.indexOf(chipOf(top.step)) + by]
      if (to) dbg.toPhase(to)
    }
  }
  const roundButton = p.round && (
    <button type="button" className={css.btn} aria-pressed={p.round.on} onClick={p.round.toggle}>
      {p.round.on ? 'Back to your own clue' : 'Step through one whole training round'}
    </button>
  )

  const onKey = (e: KeyboardEvent) => {
    if (!p.open || e.metaKey || e.ctrlKey || e.altKey) return
    const target = e.target as HTMLElement
    if (target.matches('input, select, textarea, [data-scroll]')) return
    const press = target.matches('button, summary')
    const stop = (fn: () => void) => {
      e.preventDefault()
      dbg.setPlaying(false)
      fn()
    }
    if (e.key === 'ArrowRight') stop(e.shiftKey ? () => movePhase(1) : dbg.next)
    else if (e.key === 'ArrowLeft') stop(e.shiftKey ? () => movePhase(-1) : dbg.back)
    else if (e.key === 'ArrowDown' || (e.key === 'Enter' && !press)) stop(dbg.into)
    else if (e.key === 'ArrowUp' || (e.key === 'Escape' && dbg.canOut)) stop(dbg.out)
    else if (e.key === 'Home') stop(() => dbg.go(0))
    else if (e.key === 'End') stop(() => dbg.go(dbg.nodes.length - 1))
    else if (e.key === ' ' && !press) {
      e.preventDefault()
      dbg.setPlaying(!dbg.playing)
    }
  }

  const picker = (
    <div className={css.answers} role="group" aria-label="What should come next?">
      <p className={css.label}>What should come next?</p>
      <p className={css.note}>{p.pickNote ?? 'Pick the right letter to see how wrong the machine is, and how it would learn.'}</p>
      <div className={css.chips}>
        <button type="button" className={css.pick} aria-pressed={p.answer === null} onClick={() => p.onAnswer(null)}>
          none
        </button>
        {vocab.map((ch) => (
          <button key={ch} type="button" className={css.pick} aria-pressed={p.answer === ch} aria-label={spoken(nameOf(ch))} onClick={() => p.onAnswer(ch)}>
            <CardName t={nameOf(ch)} />
          </button>
        ))}
      </div>
      {p.change && p.answer !== null && (
        <div className={css.change} aria-live="polite">
          <p>
            {p.change.kept ? 'Changed. The share of' : 'One change, learned from this one question only, would move the share of'}{' '}
            <b className={css.mono}><CardName t={nameOf(p.answer)} /></b> from <b className={css.mono}>{percent(p.change.before)}</b> to{' '}
            <b className={css.mono}>{percent(p.change.after)}</b>.
            {p.change.after > 0.9 && ' It can jump this far because it listens to one question and ignores all the others.'}
          </p>
          {p.change.kept ? (
            <button type="button" className={css.btn} onClick={p.onUndo}>Undo</button>
          ) : (
            <button type="button" className={css.primary} onClick={p.onKeep}>Keep the change</button>
          )}
        </div>
      )}
    </div>
  )

  return (
    <section className={css.debugger} aria-label="Debugger" onKeyDown={onKey}>
      <h2 className={css.h2}>Step through it</h2>
      {!p.open || !step || !dbg.node ? (
        <div className={css.stepCard}>
          <p>See every number being worked out, one step at a time, like a code debugger. Looking never changes the model.</p>
          {p.open && <p className={css.warn}>These weights and this clue could not be traced.</p>}
          <button type="button" className={css.primary} onClick={p.onOpen}>Start stepping</button> {roundButton}
        </div>
      ) : (
        <>
          <nav className={css.strip} aria-label="Phases">
            {whole
              ? roots.map((n, i) => (
                  <button key={n.step.id} type="button" className={css.phase} aria-label={n.step.title} title={n.step.title} aria-current={n === top ? 'true' : undefined} onClick={() => dbg.go(n.index)}>
                    {n.step.id.startsWith('q/') ? `Q${i + 1}` : PHASES[n.step.phase].name}
                  </button>
                ))
              : phases.map((phase) => (
                  <button key={phase} type="button" className={css.phase} aria-current={top && phase === chipOf(top.step) ? 'true' : undefined} onClick={() => dbg.toPhase(phase)}>
                    {phaseName(phase)}
                  </button>
                ))}
          </nav>
          <div className={css.controls} role="toolbar" aria-label="Debugger controls">
            <button type="button" onClick={dbg.back} aria-disabled={!dbg.canBack} title="Back (Left arrow)">← Back</button>
            <button type="button" onClick={dbg.out} aria-disabled={!dbg.canOut} title="Step out (Up arrow)">↑ Out</button>
            <button type="button" onClick={dbg.into} aria-disabled={!dbg.canInto} title="Step into (Down arrow)">↓ Into</button>
            <button type="button" className={css.nextBtn} onClick={dbg.next} aria-disabled={!dbg.canNext} title="Step over (Right arrow)">Next →</button>
          </div>
          <div className={css.minor}>
            <button type="button" className={css.link} aria-pressed={dbg.playing} aria-disabled={!dbg.canNext && !dbg.playing} onClick={() => dbg.setPlaying(!dbg.playing)}>
              {dbg.playing ? '❚❚ pause' : '▶ play'}
            </button>
            <button type="button" className={css.link} onClick={dbg.restart}>restart</button>
            <button type="button" className={css.link} onClick={p.onClose}>close</button>
          </div>
          <nav className={css.crumbs} aria-label="Where you are">
            {path(dbg.nodes, dbg.index).map((n, i, all) => (
              <span key={n.step.id}>
                <button type="button" aria-current={i === all.length - 1 ? 'step' : undefined} onClick={() => dbg.go(n.index)}>
                  {n.step.title}
                </button>
                {i < all.length - 1 && <span aria-hidden="true"> › </span>}
              </span>
            ))}
          </nav>

          <p className={css.srOnly} aria-live="polite">{step.title}</p>
          <div id="pg-step" className={css.stepCard} tabIndex={0} role="group" aria-label="Current step">
            <h3>
              {step.title} {PHASES[step.phase].usual && <small>{PHASES[step.phase].usual}</small>}
            </h3>
            <p>{step.explain}</p>
            {step.formula && (
              <>
                <span className={css.tag}>formula</span>
                <Tex tex={step.formula} />
              </>
            )}
            {step.numbers && (
              <>
                <span className={css.tag}>with the numbers</span>
                <Tex tex={step.numbers} />
              </>
            )}
            {step.result && <Result key={step.id} values={step.result} first={[p.answer === null ? null : nameOf(p.answer), names[p.guess]]} inOrder={step.phase === 'ids'} />}
            {!!step.children?.length && (
              <button type="button" className={css.link} onClick={dbg.into}>
                Go inside: {step.children.length} smaller step{step.children.length > 1 ? 's' : ''}
              </button>
            )}
          </div>

          {roundButton}
          {!whole && picker}

          <details className={css.keys}>
            <summary>Keys (work while you are in this panel)</summary>
            <p>
              <kbd>→</kbd> next · <kbd>←</kbd> back · <kbd>↓</kbd> or <kbd>Enter</kbd> into · <kbd>↑</kbd> or <kbd>Esc</kbd> out ·{' '}
              <kbd>Space</kbd> play · <kbd>Shift</kbd>+<kbd>→</kbd>/<kbd>←</kbd> next or previous phase · <kbd>Home</kbd>/<kbd>End</kbd> first or last
            </p>
          </details>

          <div className={css.outline} ref={outline}>
            {whole ? (
              <List nodes={roots} dbg={dbg} important={[]} />
            ) : (
              phases.map((phase) => (
                <Group key={phase} phase={phase} name={phaseName(phase)} dbg={dbg} current={!!top && chipOf(top.step) === phase} important={[vocab.indexOf(p.answer ?? '\u0000'), p.guess]} />
              ))
            )}
          </div>
        </>
      )}
    </section>
  )
}

/** A long list of results leads with the right answer and the guess. */
function Result({ values, first, inOrder }: { values: Value[]; first: (string | null)[]; inOrder: boolean }) {
  const [all, setAll] = useState(false)
  const rank = (v: Value) => {
    const bare = v.label.replace(/['‘’"]/g, '')
    const i = first.findIndex((ch) => ch !== null && (bare === ch || bare === show(ch) || bare === spoken(ch)))
    return i < 0 ? first.length : i
  }
  const long = values.length > 6
  // Lists of letters show the biggest after those two; lists of card places keep their order.
  const places = inOrder || values.every((v) => v.label.startsWith('number '))
  const list = long && !all ? [...values].sort((a, b) => rank(a) - rank(b) || (places ? 0 : b.value - a.value)).slice(0, 4) : values
  return (
    <>
      <span className={css.tag}>result</span>
      <div className={css.values}>
        {list.map((v, i) => (
          <span key={i} className={css.value}>
            <span>{v.label}</span>
            <b>{num(v.value, 3)}</b>
          </span>
        ))}
      </div>
      {long && (
        <button type="button" className={css.link} aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? 'show fewer' : `show the other ${values.length - list.length}`}
        </button>
      )}
    </>
  )
}

/** One phase of the outline. Closed unless it is where we are, or the reader opened it. */
function Group({ phase, name, dbg, current, important }: { phase: string; name: string; dbg: DebuggerState; current: boolean; important: number[] }) {
  const [opened, setOpened] = useState(false)
  const open = current || opened
  const roots = dbg.nodes.filter((n) => n.parent === null && chipOf(n.step) === phase)
  return (
    <div>
      <button type="button" className={css.group} aria-expanded={open} onClick={() => (current ? dbg.toPhase(phase) : setOpened(!opened))}>
        <span aria-hidden="true">{open ? '▾' : '▸'}</span> {name}
      </button>
      {open && <List nodes={roots} dbg={dbg} important={important} />}
    </div>
  )
}

function List({ nodes, dbg, important }: { nodes: Node[]; dbg: DebuggerState; important: number[] }) {
  const [all, setAll] = useState(false)
  const onPath = new Set(dbg.index >= 0 ? path(dbg.nodes, dbg.index).map((n) => n.index) : [])
  const long = nodes.length > 8
  const shown = long && !all ? nodes.filter((n, i) => i < 2 || onPath.has(n.index) || (n.step.letter !== undefined && important.includes(n.step.letter))) : nodes
  return (
    <ul>
      {shown.map((n) => {
        const children = n.step.children?.length && onPath.has(n.index) ? dbg.nodes.filter((c) => c.parent === n.index) : null
        return (
          <li key={n.step.id}>
            <button type="button" className={css.row} aria-current={n.index === dbg.index ? 'step' : undefined} onClick={() => dbg.go(n.index)}>
              {n.step.title}
              {n.step.children?.length ? <span className={css.muted}> ({n.step.children.length})</span> : null}
            </button>
            {children && <List nodes={children} dbg={dbg} important={important} />}
          </li>
        )
      })}
      {long && (
        <li>
          <button type="button" className={css.link} onClick={() => setAll(!all)}>
            {all ? 'show fewer' : `show the other ${nodes.length - shown.length}`}
          </button>
        </li>
      )}
    </ul>
  )
}
