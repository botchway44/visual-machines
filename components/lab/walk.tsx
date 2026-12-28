'use client'

// The calm way in: one box to type in, then a walk through the machine, one part at a time.

import { CardName } from './card-name'
import { DigitsButton } from './digits'
import { CSSProperties, ReactNode, useEffect, useLayoutEffect, useRef, useState, useMemo } from 'react'
import { flushSync } from 'react-dom'
import { Flow, FlowSide, FlowStage, useNarrow } from './flow'
import { Clock, PlayContext, SpeedContext, StillContext } from './stage'
import { GuessLines } from './guess-lines'
import { Linked } from './linked'
import { DotField } from './dot-field'
import css from './lab.module.css'

export type View = 'start' | 'walk' | 'all'

/** Where the reader is. It is kept above both kinds of machine, so switching keeps it. */
export type Shell = {
  view: View
  setView: (view: View) => void
  part: number
  setPart: (part: number) => void
  drawer: boolean
  setDrawer: (open: boolean) => void
  /** the machine chooser */
  setup: boolean
  setSetup: (open: boolean) => void
  flow: boolean
  setFlow: (open: boolean) => void
  flowWidth: number
  setFlowWidth: (width: number) => void
}

/** the state behind a Shell, for a screen that keeps its own */
export function useShell(first: View = 'start', width = 320): Shell {
  const [view, setView] = useState<View>(first)
  const [part, setPart] = useState(0)
  const [drawer, setDrawer] = useState(false)
  const [setup, setSetup] = useState(false)
  const [flow, setFlow] = useState(false)
  const [flowWidth, setFlowWidth] = useState(width)
  return { view, setView, part, setPart, drawer, setDrawer, setup, setSetup, flow, setFlow, flowWidth, setFlowWidth }
}

type Sides = {
  shell: Shell
  /** the dropdown that says which machine is on screen */
  machine: ReactNode
  /** the switch between the kinds of machine; nothing when only one kind is released */
  /** choosing and loading a machine */
  setup: ReactNode
  flow: FlowStage[]
}

/** The pieces at the side of both screens: the flow panel with its handle, and the machine chooser. */
function Beside({ shell, setup, flow, current, onGo, children }: Omit<Sides, 'machine'> & { current: string | null; onGo: (key: string) => void; children: ReactNode }) {
  const narrow = useNarrow()
  const list = (
    <>
      <Flow stages={flow} current={current} onGo={(key) => { if (narrow) shell.setFlow(false); onGo(key) }} />
    </>
  )
  return (
    <div className={css.beside}>
      {children}
      {!shell.flow && (
        <button type="button" className={css.handle} aria-expanded={false} onClick={() => shell.setFlow(true)}>Flow</button>
      )}
      {shell.flow && (narrow
        ? <Modal title="The whole flow" full onClose={() => shell.setFlow(false)}>{list}</Modal>
        : <FlowSide width={shell.flowWidth} onWidth={shell.setFlowWidth} onClose={() => shell.setFlow(false)}>{list}</FlowSide>)}
      {shell.setup && <Modal title="Settings" side onClose={() => shell.setSetup(false)}>{setup}</Modal>}
    </div>
  )
}

export type Part = {
  key: string
  title: string
  /** one or two plain sentences */
  say: ReactNode
  body: ReactNode
  /** the Python that does this step */
  code?: string
  /** how long play stays here, when the usual time is too short or too long (milliseconds at ×1) */
  wait?: number
  /** the same, when play shows one sum of every step */
  brief?: number
  /** the step says itself when it is done (data-pg-busy); `wait` is then only the guess of how long that takes */
  paced?: boolean
}

type TypeProps = {
  label: string
  value: string
  onChange: (value: string) => void
  onEnter: () => void
  /** the typed text again, with boxes around what is read */
  mirror: ReactNode
  ghost: ReactNode
  /** for a machine whose cards stand for things, which cannot be typed: one to tap for each */
  choices?: { ch: string; name: string }[]
}

/** the choices come first, so that the lines to the guesses start at the row that was tapped */
function TapBox(p: TypeProps & { choices: { ch: string; name: string }[] }) {
  return (
    <>
      <p className={css.invite} id="pg-tap">{p.label}</p>
      <div className={`${css.chips} ${css.tapChoices}`} role="group" aria-labelledby="pg-tap">
        {p.choices.map((c) => <button key={c.ch} type="button" className={css.pick} onClick={() => p.onChange(p.value + c.ch)}><CardName t={c.name} /></button>)}
        <button type="button" className={css.pick} disabled={!p.value} aria-label="Take the last one back" onClick={() => p.onChange(p.value.slice(0, -1))}>⌫</button>
      </div>
      <div className={`${css.writeBox} ${css.startBox} ${css.tapped}`} aria-live="polite">
        {p.mirror}
        <span className={css.ghost}>{p.ghost}</span>
      </div>
    </>
  )
}

function TypeBox(p: TypeProps) {
  const scroller = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const box = scroller.current
    const area = box?.querySelector('textarea')
    if (box && area && area.selectionStart >= area.value.length - 1) box.scrollTop = box.scrollHeight
  }, [p.value])
  return (
    <>
      <label htmlFor="pg-text" className={css.invite}>{p.label}</label>
      <div className={`${css.writeBox} ${css.startBox}`} ref={scroller}>
        <div className={css.writeInner}>
          <div className={css.mirror} aria-hidden="true">
            {p.mirror}
            <span className={css.ghost}>{p.ghost}</span>
            {'\u200b'}
          </div>
          <textarea
            id="pg-text"
            className={css.textarea}
            value={p.value}
            rows={1}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            autoComplete="off"
            onChange={(e) => p.onChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                p.onEnter()
              }
            }}
          />
        </div>
      </div>
    </>
  )
}

/** The first screen. */
export type Guess = { name: string; share: number }

/** The lowercase letters a machine has no card for, in one plain line. */
export function missingLetters(tokens: string[], reason: (missing: string[]) => string) {
  const missing = Array.from('abcdefghijklmnopqrstuvwxyz').filter((c) => !tokens.includes(c))
  if (!missing.length) return null
  const list = missing.length === 1 ? missing[0] : `${missing.slice(0, -1).join(', ')} or ${missing[missing.length - 1]}`
  return `There is no ${list}: ${reason(missing)}, so there are no cards for them.`
}

/** a to z first, then the space, the full stop and the rest */
const byName = (a: Guess, b: Guess) => Number(!/^[a-z]/i.test(a.name)) - Number(!/^[a-z]/i.test(b.name)) || a.name.localeCompare(b.name)

/** the sliders that open the settings */
export function SettingsButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className={css.back} aria-label="Settings" title="Settings" aria-haspopup="dialog" onClick={onClick}>
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
        <path d="M4 7h9M19 7h1M4 17h3M13 17h7" />
        <circle cx="16" cy="7" r="2.5" />
        <circle cx="10" cy="17" r="2.5" />
      </svg>
    </button>
  )
}

/** The top of both screens: the way back on the left, the machine in the middle, docs and settings on the right. */
function Header({ shell, machine, children }: { shell: Shell; machine: ReactNode; children?: ReactNode }) {
  return (
    <header className={css.walkHead}>
      <div className={css.headLeft}>{children}</div>
      {machine}
      <div className={css.headRight}>
        {/* a new tab, so that what was typed and changed here is not lost */}
        <a className={`${css.back} ${css.docsLink}`} href="/docs" target="_blank" rel="noreferrer" aria-label="docs (opens in a new tab)" title="Docs">docs</a>
        <SettingsButton onClick={() => shell.setSetup(true)} />
      </div>
    </header>
  )
}

export function Start({ back, learn, scores, guesses, onPick, warn, missing, onGo, shell, machine, setup, flow, onJump, ...type }: TypeProps & Sides & {
  guesses: Guess[]
  /** a way out, for a screen that lies over another one */
  back?: ReactNode
  /** where to read about this machine */
  learn?: ReactNode
  /** what rides along the lines out: each guess's score */
  scores: number[]
  onPick: (i: number) => void
  warn: ReactNode
  /** which letters have no card; nothing for a word machine */
  missing: string | null
  onGo: () => void
  /** go straight to one part of the walk-through */
  onJump: (key: string) => void
}) {
  const [all, setAll] = useState(false)
  const [az, setAz] = useState(false)
  const area = useRef<HTMLDivElement>(null)
  // Biggest share first. The number kept with each guess is its place in the machine's list.
  const ranked = guesses.map((g, i) => ({ ...g, i })).sort((a, b) => b.share - a.share)
  const top = ranked[0]?.i
  const shown = !all ? ranked.slice(0, 5) : az ? [...ranked].sort(byName) : ranked
  // the shares of the guesses the lines run to; a new list whenever the text or the numbers change
  const lined = useMemo(() => (all ? [] : shown.map((g) => g.share)), [all, type.value, guesses])
  return (
    <div className={`${css.root} ${css.screen}`} data-pg-screen="">
      <h1 className={css.srOnly}>Visual Machines: see how a tiny language model guesses</h1>
      <Beside shell={shell} setup={setup} flow={flow} current={null} onGo={onJump}>
      <div className={css.startMain}>
        <DotField />
      <Header shell={shell} machine={machine}>{back}</Header>
      <p className={css.phoneNote}>For the best experience, use a desktop.</p>
      <div className={css.middle}>
        <div ref={area}>
        {type.choices ? <TapBox {...type} choices={type.choices} /> : <TypeBox {...type} />}
        <div role="status">{warn}</div>
        {all ? null : <GuessLines area={area} shares={lined} scores={shown.map((g) => scores[g.i])} />}
        {all && (
          <div className={css.order} role="group" aria-label="Order of the guesses">
            <button type="button" aria-pressed={!az} onClick={() => setAz(false)}>By share</button>
            <button type="button" aria-pressed={az} onClick={() => setAz(true)}>A to Z</button>
          </div>
        )}
        <ul className={css.guesses} aria-live="polite">
          {shown.map((g) => (
            <li key={g.i}>
              <button type="button" data-pg-guess="" className={g.i === top ? css.best : undefined} onClick={() => onPick(g.i)}>
                <b><CardName t={g.name} /></b>
                <span>{(g.share * 100).toFixed(1)}%</span>
              </button>
            </li>
          ))}
        </ul>
        </div>
        <p className={css.startGuess}>{all ? 'Every guess. Tap one to add it.' : 'The top guesses. Tap one to add it.'}</p>
        {ranked.length > 5 && (
          <button type="button" className={css.more} aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? 'Show the top 5' : `Show all ${ranked.length} guesses`}
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" style={all ? { transform: 'rotate(180deg)' } : undefined}>
              <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
        {all && missing && <p className={css.note}>{missing}</p>}
        {learn}
      </div>
      <button type="button" className={css.down} onClick={onGo}>
        <span>See how it guesses</span>
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <path d="M5 9l7 7 7-7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      </div>
      </Beside>
    </div>
  )
}

/** A box that opens over the page, with the keyboard kept inside it. Escape closes it. */
export function Modal({ title, side, full, onClose, children }: { title: string; side?: boolean; full?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  // a panel at the side can be dragged wider, or opened over the whole page
  const [width, setWidth] = useState<number | null>(null)
  const [whole, setWhole] = useState(false)
  const stretch = (to: number) => { setWhole(false); setWidth(Math.max(320, Math.min(window.innerWidth, to))) }
  useEffect(() => {
    const dialog = ref.current!
    if (!dialog.open) dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={`${css.modal} ${side ? css.drawer : ''} ${full ? css.full : ''}`}
      aria-label={title}
      style={side ? { width: whole ? '100vw' : width ?? undefined, maxWidth: '100vw' } : undefined}
      onCancel={(e) => { e.preventDefault(); onClose() }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      {side && (
        <div
          className={css.grip}
          role="separator"
          aria-orientation="vertical"
          aria-label="Drag to make the panel wider or narrower"
          tabIndex={0}
          onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId) }}
          onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && stretch(window.innerWidth - e.clientX)}
          onKeyDown={(e) => {
            const by = e.key === 'ArrowLeft' ? 80 : e.key === 'ArrowRight' ? -80 : 0
            if (by) { e.preventDefault(); stretch(ref.current!.offsetWidth + by) }
          }}
        />
      )}
      <div className={css.modalIn}>
        <header className={css.modalHead}>
          <h2>{title}</h2>
          {side && (
            <button type="button" className={`${css.closeX} ${css.wholeBtn}`} aria-pressed={whole} aria-label={whole ? 'Back to a side panel' : 'Show on the full page'} title={whole ? 'Back to a side panel' : 'Show on the full page'} onClick={() => setWhole(!whole)}>
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={whole ? 'M7 3v4H3M11 3v4h4M7 15v-4H3M11 15v-4h4' : 'M3 7V3h4M15 7V3h-4M3 11v4h4M15 11v4h-4'} />
              </svg>
            </button>
          )}
          <button type="button" className={css.closeX} aria-label="Close" onClick={onClose}>×</button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

type WalkProps = Sides & {
  parts: Part[]
  /** the clue the machine reads, as it is written on screen */
  /** the weights and the choice of machine, for the side drawer */
  drawer: ReactNode
  /** the open calculation, if any */
  sheet: ReactNode
  onSheetClose: () => void
  drawerTitle?: string
  /** in place of the usual header */
  head?: ReactNode
  /** controls that stay above the step */
  top?: ReactNode
  /** play is held by whoever is above, who is also told when it starts and stops */
  playing?: boolean
  onPlaying?: (playing: boolean) => void
  /** still working: play waits */
  hold?: boolean
  /** play has reached the last part. True when there is more after it, so play goes on. */
  onEnd?: () => boolean
  /** by hand past the last part or before the first: where that leads, or nothing when there is no more */
  beyond?: { back?: () => void; next?: () => void }
  /** changes when the same parts are about new numbers, so that play times them afresh */
  run?: number
  /** play shows one sum of every step, and does not go down the page */
  brief?: boolean
}

/** how long play stays on the sums of one step, in milliseconds at ×1 */
export const waitOf = (part: Part, brief?: boolean) => (brief ? part.brief ?? Math.min(part.wait ?? 4500, 4500) : part.wait ?? 4500)

export function Walk({ shell, machine, setup, flow, parts, drawer, sheet, onSheetClose, drawerTitle = 'Weights', head, top, playing: held, onPlaying, hold, onEnd, beyond, run, brief = false }: WalkProps) {
  const at = Math.min(shell.part, parts.length - 1)
  const part = parts[at]
  // "Show everything" is the same steps, one under another
  const whole = shell.view === 'all'
  const stage = useRef<HTMLDivElement>(null)
  const [own, setOwn] = useState(false)
  const playing = held ?? own
  const setPlaying = onPlaying ?? setOwn
  const [speed, setSpeed] = useState(1)
  const shared = useMemo<[number, (n: number) => void]>(() => [speed, setSpeed], [speed])
  const busy = shell.drawer || shell.setup || !!sheet
  // Between the letters, the cards and the pool, the same letters and numbers glide to their new places.
  const [glided, setGlided] = useState(false)
  // how far play has come in this step: a pause, the settings or another speed do not start the step again
  const clock = useRef<Clock>({ key: '', ms: 0 })
  const now = `${part.key} ${run}`
  if (clock.current.key !== now) clock.current = { key: now, ms: 0 }
  // the pause button holds a sum where it is; touching the page lets it be finished
  const [paused, setPaused] = useState(false)
  const on = playing && !hold
  const mode = !onEnd ? 'off' : on && !busy ? 'on' : (on && busy) || paused ? 'paused' : 'off'
  const tour = useMemo(() => ({ mode, clock: clock.current, brief }) as const, [mode, now, brief])
  const go = (to: number) => {
    const next = Math.max(0, Math.min(parts.length - 1, to))
    const same = (i: number) => ['letters', 'cards', 'pool'].includes(parts[i]?.key)
    const glide = next !== at && same(at) && same(next) && 'startViewTransition' in document && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (!glide) {
      setGlided(false)
      shell.setPart(next)
      return
    }
    const glider = document as unknown as { startViewTransition: (change: () => void) => { ready: Promise<void> } }
    const moving = glider.startViewTransition(() => {
      flushSync(() => { setGlided(true); shell.setPart(next) })
      if (stage.current) stage.current.scrollTop = 0
    })
    // pressing on again before the glide ends skips it, which is fine
    moving.ready.catch(() => {})
  }
  /** the reader moved by hand */
  const move = (to: number) => {
    setPlaying(false)
    setPaused(false)
    if (whole) {
      document.getElementById(`pg-step-${parts[to]?.key}`)?.scrollIntoView({ block: 'start' })
      return
    }
    const past = to < 0 ? beyond?.back : to >= parts.length ? beyond?.next : undefined
    if (past) past()
    else go(to)
  }
  const first = at === 0 && !beyond?.back
  const last = at === parts.length - 1 && !beyond?.next

  // Play runs the whole journey, one part after another, and stops at the pick.
  useEffect(() => {
    if (!playing || busy || hold) return
    const end = at === parts.length - 1
    if (end && !onEnd) {
      setPlaying(false)
      return
    }
    let page = 0
    let waited = false
    const next = () => {
      const box = stage.current
      if (!box?.getClientRects().length) return setPlaying(false)
      // a step that is still working through its sums says so; once it is done, leave a moment to read it
      if (onEnd && box.querySelector('[data-pg-busy]')) {
        waited = true
        t = setTimeout(next, 500 / speed)
        return
      }
      if (waited) {
        waited = false
        t = setTimeout(next, 1500 / speed)
        return
      }
      // in training the sums at the top have been shown; now what is under them, a screen at a time
      const left = box.scrollHeight - box.clientHeight - box.scrollTop
      if (onEnd && !brief && parts.length > 1 && left > 24) {
        page ||= Math.max(box.clientHeight * 0.7, left / 4)
        box.scrollBy({ top: page, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
        t = setTimeout(next, 2400 / speed)
        return
      }
      if (!end) go(at + 1)
      else if (!onEnd!()) setPlaying(false)
    }
    const time = clock.current
    const began = performance.now()
    let t = setTimeout(next, Math.max(400, waitOf(part, brief || part.paced) - time.ms) / speed)
    return () => {
      clearTimeout(t)
      time.ms += (performance.now() - began) * speed
    }
  }, [playing, busy, hold, at, speed, parts.length, run, brief])

  // before the new part is drawn, so that its bottom is never seen for a moment
  useLayoutEffect(() => {
    if (stage.current) stage.current.scrollTop = 0
  }, [at])

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      // nothing to step through while another screen is on top
      if (!stage.current?.getClientRects().length) return
      if (whole || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || e.defaultPrevented) return
      // tables keep their own arrow keys, and so do the boxes that open over the page
      if ((e.target as HTMLElement).closest?.('input, select, textarea, dialog, [data-scroll], [data-flow], [role="slider"]')) return
      const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
      if (!by) return
      e.preventDefault()
      move(at + by)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })

  return (
    <div className={`${css.root} ${css.screen} ${head ? css.clearFoot : ''}`} data-pg-screen="">
      {head ?? (
        <Header shell={shell} machine={machine}>
          <button type="button" className={css.back} aria-label="Back to typing" title="Back to typing" onClick={() => shell.setView('start')}>
            <svg width="10" height="16" viewBox="0 0 10 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8 2 2 8l6 6" /></svg>
          </button>
        </Header>
      )}
      {top}

      <Beside shell={shell} setup={head ? setup :
        <>
          <div className={css.openAs}>
            <button type="button" onClick={() => { shell.setSetup(false); shell.setFlow(true) }}>Flow</button>
            <button type="button" onClick={() => { shell.setSetup(false); shell.setDrawer(true) }}>Weights</button>
            <button type="button" onClick={() => { shell.setSetup(false); shell.setView(whole ? 'walk' : 'all') }}>{whole ? 'Step by step' : 'Show everything'}</button>
          </div>
          {setup}
        </>
      } flow={flow} current={part.key} onGo={(key) => move(parts.findIndex((p) => p.key === key))}>
      <div
        className={css.walkStage}
        ref={stage}
        style={{ '--speed': speed } as CSSProperties}
        // touching the picture hands it to the reader
        onPointerDown={() => { setPlaying(false); setPaused(false) }}
        // and so does a button in it that is pressed with the keyboard
        onClickCapture={() => { setPlaying(false); setPaused(false) }}
        onWheel={() => { setPlaying(false); setPaused(false) }}
      >
        <SpeedContext.Provider value={shared}>
          <StillContext.Provider value={whole}>
          <PlayContext.Provider value={tour}>
            {(whole ? parts : [part]).map((p) => (
              <section key={p.key} id={`pg-step-${p.key}`} className={`${css.part} ${whole ? css.stacked : ''}`} data-glided={!whole && glided}>
                {whole ? <h2>{p.title}</h2> : <h1>{p.title}</h1>}
                {p.say && <p className={css.say}>{p.say}</p>}
                <Linked>{p.body}</Linked>
                {p.code && (
                  <details className={css.code}>
                    <summary>The Python for this step</summary>
                    <pre tabIndex={0}><code>{p.code}</code></pre>
                  </details>
                )}
              </section>
            ))}
          </PlayContext.Provider>
          </StillContext.Provider>
        </SpeedContext.Provider>
      </div>
      </Beside>

      {/* A small floating pill, so the machine gets the whole screen. */}
      {!whole && (
        <nav className={css.walkFoot} aria-label="Parts of the walk-through">
          <button type="button" className={css.pillBtn} aria-label="Back" title="Back" onClick={() => move(at - 1)} aria-disabled={first}>←</button>
          <button
            type="button"
            className={css.pillBtn}
            aria-label={playing ? 'Pause' : 'Play'}
            title={playing ? 'Pause' : 'Play'}
            onClick={() => {
              // at the very end it starts over; anywhere else it goes on from here
              if (!playing && at === parts.length - 1 && !beyond?.next) go(0)
              setPaused(playing)
              setPlaying(!playing)
            }}
          >
            {playing ? '❚❚' : '▶'}
          </button>
          <button type="button" className={css.pillWhere} title="See every part" onClick={() => shell.setFlow(!shell.flow)} aria-expanded={shell.flow}>
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <circle cx="9" cy="9" r="7" fill="none" stroke="currentColor" strokeOpacity="0.18" strokeWidth="2" />
              <circle cx="9" cy="9" r="7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeDasharray={2 * Math.PI * 7} strokeDashoffset={2 * Math.PI * 7 * (1 - (at + 1) / parts.length)} transform="rotate(-90 9 9)" />
            </svg>
            <span className={css.pillCount}>{at + 1}/{parts.length}</span>
            <span className={css.pillTitle}>{part.title}</span>
          </button>
          <button type="button" className={`${css.pillBtn} ${css.pillNext}`} aria-label="Next" title="Next" onClick={() => move(at + 1)} aria-disabled={last}>→</button>
          <DigitsButton />
          <select className={css.pillSpeed} aria-label="Speed" value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
            <option value={0.5}>×0.5</option>
            <option value={1}>×1</option>
            <option value={2}>×2</option>
            <option value={4}>×4</option>
          </select>
          <p className={css.srOnly} aria-live="polite">Part {at + 1} of {parts.length}: {part.title}</p>
        </nav>
      )}

      {shell.drawer && (
        <Modal title={drawerTitle} side onClose={() => shell.setDrawer(false)}>{drawer}</Modal>
      )}
      {sheet && <Modal title="The calculation" side onClose={onSheetClose}>{sheet}</Modal>}
    </div>
  )
}
