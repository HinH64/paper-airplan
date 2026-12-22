import type { Paper } from './paper'

/** Undo and redo. Papers never change, so an undone paper is the very same one. */
export interface History {
  past: readonly Paper[]
  present: Paper
  future: readonly Paper[]
}

export const startHistory = (paper: Paper): History => ({ past: [], present: paper, future: [] })

export const record = ({ past, present }: History, next: Paper): History =>
  ({ past: [...past, present], present: next, future: [] })

export function undo(history: History): History {
  const present = history.past.at(-1)
  if (!present) return history
  return { past: history.past.slice(0, -1), present, future: [history.present, ...history.future] }
}

export function redo(history: History): History {
  const [present, ...future] = history.future
  if (!present) return history
  return { past: [...history.past, history.present], present, future }
}
