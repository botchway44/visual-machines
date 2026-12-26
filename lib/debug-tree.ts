import type { Step } from './types'

/** The step tree laid out in reading order (parent first), which makes every move a simple jump. */
export type Node = {
  step: Step
  index: number
  parent: number | null
  depth: number
  /** index of the first node after this one and everything inside it */
  end: number
}

export function flatten(steps: Step[]): Node[] {
  const nodes: Node[] = []
  const walk = (list: Step[], parent: number | null, depth: number) => {
    for (const step of list) {
      const node: Node = { step, index: nodes.length, parent, depth, end: 0 }
      nodes.push(node)
      if (step.children?.length) walk(step.children, node.index, depth + 1)
      node.end = nodes.length
    }
  }
  walk(steps, null, 0)
  return nodes
}

export const into = (nodes: Node[], i: number) => (nodes[i].step.children?.length ? i + 1 : over(nodes, i))
export const over = (nodes: Node[], i: number) => (nodes[i].end < nodes.length ? nodes[i].end : i)

export function out(nodes: Node[], i: number): number {
  const p = nodes[i].parent
  if (p === null) return i
  return nodes[p].end < nodes.length ? nodes[p].end : p
}

export function path(nodes: Node[], i: number): Node[] {
  const list: Node[] = []
  for (let at: number | null = i; at !== null && nodes[at]; at = nodes[at].parent) list.unshift(nodes[at])
  return list
}

/** Which button of the phase row a step belongs to. */
export const chipOf = (step: Step) => step.chip ?? step.phase

/** Find the same step again after the text or the weights changed. */
export function find(nodes: Node[], id: string | null, phase: string | null): number {
  if (id) {
    const parts = id.split('/')
    for (let n = parts.length; n > 0; n--) {
      const prefix = parts.slice(0, n).join('/')
      const hit = nodes.findIndex((x) => x.step.id === prefix)
      if (hit >= 0) return hit
    }
  }
  const same = nodes.findIndex((x) => chipOf(x.step) === phase)
  return same >= 0 ? same : 0
}
