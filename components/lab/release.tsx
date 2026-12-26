'use client'

// What is released, as the server decided it, for any piece of the screen that needs to know.

import { createContext, useContext } from 'react'
import type { Released } from '@/lib/lessons'

export const ReleaseContext = createContext<Released[]>([])

export function useRelease() {
  const lessons = useContext(ReleaseContext)
  /** the ids of the attention and transformer machines that may be shown */
  const tokens = lessons.filter((l) => l.attention).flatMap((l) => l.machines.map((m) => m.id))
  return { lessons, tokens }
}
