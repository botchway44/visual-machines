'use client'

// What is picked at the top of a screen is lit in the tables below it. A chooser says what was picked, and a
// table with as many columns (for a place) or rows (for a letter) lights that one.

import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react'

const Lit = createContext<{ lit: Record<string, number>; light: (key: string, i: number) => void }>({ lit: {}, light: () => {} })

export function Linked({ children }: { children: ReactNode }) {
  const [lit, setLit] = useState<Record<string, number>>({})
  const light = useCallback((key: string, i: number) => setLit((old) => (old[key] === i ? old : { ...old, [key]: i })), [])
  return <Lit.Provider value={{ lit, light }}>{children}</Lit.Provider>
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
