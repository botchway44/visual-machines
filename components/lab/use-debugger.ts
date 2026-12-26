'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { chipOf, find, flatten, into, Node, out, over } from '@/lib/debug-tree'
import type { Step } from '@/lib/types'

type Cursor = { id: string | null; phase: string | null }
const START: Cursor = { id: null, phase: null }

/** The debugger's memory: where we are and how we got here. `steps` is null while it is closed. */
export function useDebugger(steps: Step[] | null) {
  const [cursor, setCursor] = useState<Cursor>(START)
  const [history, setHistory] = useState<Cursor[]>([])
  const [playing, setPlaying] = useState(false)
  const nodes = useMemo<Node[]>(() => (steps ? flatten(steps) : []), [steps])
  const index = nodes.length ? find(nodes, cursor.id, cursor.phase) : -1
  const node = index >= 0 ? nodes[index] : null

  const go = useCallback(
    (to: number) => {
      const next = nodes[to]
      if (!next || to === index) return
      setHistory((h) => [...h.slice(-500), { id: nodes[index].step.id, phase: chipOf(nodes[index].step) }])
      setCursor({ id: next.step.id, phase: chipOf(next.step) })
    },
    [nodes, index]
  )

  const back = () => {
    const previous = history[history.length - 1]
    if (!previous) return
    setPlaying(false)
    setHistory(history.slice(0, -1))
    setCursor(previous)
  }

  /** Jump to the first step of a phase, also when the trace is not built yet. */
  const toPhase = (phase: string) => {
    setPlaying(false)
    const at = nodes.findIndex((n) => chipOf(n.step) === phase)
    if (at >= 0) go(at)
    else setCursor({ id: null, phase })
  }

  /** Open one step by its id, also when the trace is not built yet. */
  const openStep = (id: string, phase: string) => {
    setPlaying(false)
    setHistory([])
    setCursor({ id, phase })
  }

  const restart = () => {
    setPlaying(false)
    setHistory([])
    setCursor(START)
  }

  useEffect(() => {
    if (!playing || index < 0) return
    const next = over(nodes, index)
    if (next === index) {
      setPlaying(false)
      return
    }
    const t = setTimeout(() => go(next), 1600)
    return () => clearTimeout(t)
  }, [playing, index, nodes, go])

  return {
    nodes,
    index,
    node,
    playing,
    setPlaying,
    go,
    back,
    restart,
    toPhase,
    openStep,
    canBack: history.length > 0,
    canNext: node ? over(nodes, index) !== index : false,
    canInto: node ? into(nodes, index) !== index : false,
    canOut: node ? out(nodes, index) !== index : false,
    next: () => node && go(over(nodes, index)),
    into: () => node && go(into(nodes, index)),
    out: () => node && go(out(nodes, index)),
  }
}

export type DebuggerState = ReturnType<typeof useDebugger>
