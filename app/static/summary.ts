// How the private summary points at the code: a link to the line in the pull
// request diff (Bitbucket's own anchors), and the points to act on first.
import type { SummaryItem } from '../src/types'

/** The diff of the pull request at this file's line, or at the file when no line is known. */
export function diffLink(prUrl: string | null, file: string, line: number | null): string | null {
  if (!prUrl) return null
  const path = file.split('/').map(encodeURIComponent).join('/')
  return `${prUrl.replace(/\/$/, '')}/diff#${line ? `L${path}T${line}` : `chg-${path}`}`
}

/** Keep plan order in each section. Skipped topics must remain visible. */
export function groupPoints(items: SummaryItem[]) {
  const groups: Record<SummaryItem['status'], SummaryItem[]> = { recheck: [], not_discussed: [], clear: [] }
  for (const item of items) groups[item.status].push(item)
  return groups
}
