'use client'

// The lessons that were loaded, for any piece of the screen that needs them.

import { createContext, useContext } from 'react'
import type { Library } from '@/lib/library'

export const LibraryContext = createContext<Library | null>(null)

export function useLibrary() {
  const library = useContext(LibraryContext)
  if (!library) throw new Error('The lessons are not loaded.')
  return library
}
