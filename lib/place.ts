import type { Model, TokenModel } from './types'

/** Where the reader is in a training, kept for this tab, so that a reload comes back to the same screen. */
export type Place = {
  id: string
  /** a machine the reader made is nowhere else once the page is gone, so it is kept with its place */
  model?: Model | TokenModel
  round: number
  part: number
  random: boolean
  quick: boolean
  brief: boolean
  last: number | null
}

const KEY = 'vm-training-place'

export function readPlace(): Place | null {
  try { return JSON.parse(sessionStorage.getItem(KEY) ?? 'null') } catch { return null }
}
export function savePlace(place: Place) {
  try { sessionStorage.setItem(KEY, JSON.stringify(place)) } catch {}
}
export function clearPlace() {
  try { sessionStorage.removeItem(KEY) } catch {}
}
