// How the private summary points at the code: a link to the line in the pull
// request diff (Bitbucket's own anchors), and the points to act on first.
import type { SummaryItem } from '../src/types'

/** The diff of the pull request at this file's line, or at the file when no line is known. */
export function diffLink(prUrl: string | null, file: string, line: number | null): string | null {
  if (!prUrl) return null
  const path = encodeURI(file)
  return `${prUrl.replace(/\/$/, '')}/diff#${line ? `L${path}T${line}` : `chg-${path}`}`
}

const ORDER: Record<SummaryItem['status'], number> = { recheck: 0, not_discussed: 1, clear: 2 }

/** Points to revisit first, then those not discussed, then the clear ones; same order within each. */
export const byPriority = (items: SummaryItem[]) => [...items].sort((a, b) => ORDER[a.status] - ORDER[b.status])
