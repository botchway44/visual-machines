'use client'

import dynamic from 'next/dynamic'
import { useEffect, useMemo, useState } from 'react'
import type { Released } from '@/lib/lessons'
import { CardPlayground } from './playground'
import type { RealFiles } from '@/lib/real-store'
import { presets } from '@/lib/presets'
import { ReleaseContext } from './release'
import type { Model, TokenModel } from '@/lib/types'
import type { Shell, View } from './walk'
import css from './playground.module.css'

// The attention and transformer weights are larger, so they are only fetched when asked for.
// only fetched when someone hands over a real model
const RealScreen = dynamic(() => import('./real').then((m) => m.RealScreen), { ssr: false })
const TokenPlayground = dynamic(() => import('./token-playground').then((m) => m.TokenPlayground), {
  ssr: false,
  loading: () => <div className={css.root}><p className={css.top}>Loading…</p></div>,
})

type Family = 'cards' | 'tokens'

export function Playground({ released }: { released: Released[] }) {
  const [hidden, setHidden] = useState(false)
  const lessons = useMemo(() => (hidden ? released.filter((l) => !l.attention) : released), [hidden, released])
  const tokens = lessons.filter((l) => l.attention).flatMap((l) => l.machines.map((m) => m.id))
  const [family, setFamily] = useState<Family>('cards')
  const [card, setCard] = useState<Model | null>(null)
  const [token, setToken] = useState<TokenModel | null>(null)

  const [view, setView] = useState<View>('start')
  const [part, setPart] = useState(0)
  const [drawer, setDrawer] = useState(false)
  const [setup, setSetup] = useState(false)
  const [flow, setFlow] = useState(false)
  const [flowWidth, setFlowWidth] = useState(320)
  const [lesson, setLesson] = useState<string | null>(null) // a machine asked for from the other family
  const [real, setReal] = useState<RealFiles | null>(null) // a downloaded GPT-2 model the reader handed over
  const shell: Shell = { view, setView, part, setPart, drawer, setDrawer, setup, setSetup, flow, setFlow, flowWidth, setFlowWidth }

  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    // Only while developing: see the page as it is before the attention articles are out.
    if (process.env.NODE_ENV !== 'production' && q.has('hide-attention')) {
      setHidden(true)
      return
    }
    // a link to a machine that is not released falls back to the default card machine
    if (tokens.includes(q.get('model') ?? '')) setFamily('tokens')
  }, [])

  useEffect(() => {
    const open = (e: Event) => setReal((e as CustomEvent<RealFiles>).detail)
    window.addEventListener('pg-real', open)
    return () => window.removeEventListener('pg-real', open)
  }, [])

  const show = (next: Family) => {
    setCard(null)
    setToken(null)
    setLesson(null)
    window.history.replaceState(window.history.state, '', window.location.pathname)
    setPart(0)
    setFamily(next)
  }

  /** Open a lesson's machine that belongs to the other family. */
  const other = (next: Family, id: string) => {
    show(next)
    if (next === 'tokens') setLesson(id)
    else setCard(presets.find((m) => m.id === id) ?? null)
  }

  const families = tokens.length === 0 ? null : (
    <div className={`${css.tabs} ${css.families}`} role="group" aria-label="Which kind of machine">
      <button type="button" aria-pressed={family === 'cards'} onClick={() => family !== 'cards' && show('cards')}>
        Cards
      </button>
      <button type="button" aria-pressed={family === 'tokens'} onClick={() => family !== 'tokens' && show('tokens')}>
        Attention and transformer
      </button>
    </div>
  )

  const screen = family === 'cards' || tokens.length === 0 ? (
    <CardPlayground
      shell={shell}
      initial={card}
      families={families}
      onLesson={(id) => other('tokens', id)}
      onOther={(m) => {
        setToken(m)
        setFamily('tokens')
      }}
    />
  ) : (
    <TokenPlayground
      shell={shell}
      initial={token}
      families={families}
      lesson={lesson}
      onLesson={(id) => other('cards', id)}
      onCards={(m) => {
        setCard(m)
        setFamily('cards')
      }}
    />
  )

  if (real) return <RealScreen files={real} onBack={() => setReal(null)} />
  return <ReleaseContext.Provider value={lessons}>{screen}</ReleaseContext.Provider>
}
