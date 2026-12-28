'use client'

// What is picked at the top of a screen is lit in the tables below it. A chooser says what was picked, and a
// table with as many columns (for a place) or rows (for a letter) lights that one.

import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react'

const Lit = createContext<{ lit: Record<string, number>; light: (key: string, i: number) => void }>({ lit: {}, light: () => {} })

export function Linked({ children }: { children: ReactNode }) {
  const [lit, setLit] = useState<Record<string, number>>({})
  const light = useCallback((key: string, i: number) => setLit((old) => (old[key] === i ? old : { ...old, [key]: i })), [])
  // a click keeps one multiplication lit; pointing at another shows it for as long as the pointer is there
  const box = useRef<HTMLDivElement>(null)
  const pinned = useRef<string | null>(null)
  useEffect(() => {
    // what is picked above can move the marks to other cells
    const see = new MutationObserver(() => trace(box.current!, pinned.current))
    see.observe(box.current!, { subtree: true, childList: true, attributeFilter: ['data-term'] })
    return () => see.disconnect()
  }, [])
  return (
    <Lit.Provider value={{ lit, light }}>
      <div
        ref={box}
        style={{ display: 'contents' }}
        onPointerOver={(e) => trace(e.currentTarget, termOf(e.target) ?? pinned.current)}
        onPointerLeave={(e) => e.pointerType === 'mouse' && trace(e.currentTarget, pinned.current)}
        onClick={(e) => {
          const term = termOf(e.target)
          if (!term) return
          // the same one again lets it go
          pinned.current = term === pinned.current ? null : term
          trace(e.currentTarget, pinned.current)
        }}
      >
        {children}
      </div>
    </Lit.Provider>
  )
}

const termOf = (target: EventTarget) => (target as Element).closest?.('[data-term]')?.getAttribute('data-term') ?? null

/** One multiplication is spread over a drawing, a sum and a table; its parts share `data-term="group:number"`.
 *  This marks all of them and dims the other multiplications of the group. */
function trace(root: Element, term: string | null) {
  const group = term?.slice(0, term.lastIndexOf(':') + 1)
  root.querySelectorAll('[data-term]').forEach((el) => {
    const own = el.getAttribute('data-term')!
    const same = group !== undefined && own.startsWith(group)
    el.toggleAttribute('data-on', same && own === term)
    el.toggleAttribute('data-dim', same && own !== term)
  })
}

/** says which of `count` is picked; `count` of 0 says nothing */
export function useLight(axis: 'col' | 'row', count: number, i: number) {
  const { light } = useContext(Lit)
  useEffect(() => {
    if (count) light(axis + count, i)
  }, [axis, count, i, light])
}

/** the picked one among `count` columns or rows, if a chooser on this screen has that many */
export function useLit(axis: 'col' | 'row', count: number): number | undefined {
  return useContext(Lit).lit[axis + count]
}
