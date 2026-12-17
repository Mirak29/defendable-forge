// Only these fields may leave the author’s private session.
import type { BadgePreview, Session, SummaryItem } from './types'

export type Badge = { success: boolean; message: string }

/** The label used for both preview and reviewer views. */
export const CHECK_NAME = 'Explained by the author'

/** How many points to revisit the message names before "and N more". */
export const MAX_NAMED_POINTS = 3

const NOT_YET = 'Not explained yet. The author can explain these changes in the Defendable panel.'
const EARLIER =
  'The author explained an earlier commit, not the latest changes. They can explain them again in the Defendable panel.'

const place = ({ file, line }: SummaryItem) => (line === null ? file : `${file}:${line}`)

function whereToLook(items: SummaryItem[]): string {
  const revisit = items.filter((item) => item.status === 'recheck')
  if (revisit.length === 0) return 'Nothing flagged to re-check.'
  const named = revisit.slice(0, MAX_NAMED_POINTS).map((item) => `${item.topic} (${place(item)})`)
  const more = revisit.length - named.length
  return `Worth a look: ${named.join(', ')}${more > 0 ? `, and ${more} more` : ''}.`
}

function describe(session: Session, items: SummaryItem[], head: string) {
  // Keep the exact disclosure of pre-reflection badges. Their authors never
  // consented to publishing additional topics when the format changed.
  if (session.badgeVersion === 2) {
    const topics = items.filter(i => i.status !== 'not_discussed')
      .map(i => `${i.topic} (${place(i)})`)
    return [`Commit ${head.slice(0, 7)}.`, session.partial ? 'Partial diff.' : '',
      `Topics explored: ${topics.join(', ')}.`].filter(Boolean).join(' ')
  }
  const skipped = items.filter(i => i.status === 'not_discussed').length
  return [
    `Explained on commit ${head.slice(0, 7)}.`,
    session.partial ? 'Partial diff.' : '',
    skipped ? `${skipped} not discussed.` : '',
    whereToLook(items),
  ].filter(Boolean).join(' ')
}

/** A badge is meaningful only for the verified head and a discussed topic. */
export function badgeOf(session: Session | null | undefined, headCommit: string | null): Badge {
  if (!session?.shared || session.status !== 'done' || !session.summary) return { success: false, message: NOT_YET }
  if (session.headCommit !== headCommit) return { success: false, message: EARLIER }
  const items = session.summary.items.filter(i => !i.disputed)
  if (!headCommit || !items.some(item => item.status !== 'not_discussed')) return { success: false, message: NOT_YET }
  return { success: true, message: describe(session, items, headCommit) }
}

/** What reviewers would see if the author shared this result now; null until there is a result. */
export function previewOf(session: Session): BadgePreview | null {
  if (session.status !== 'done' || !session.summary) return null
  const badge = badgeOf({ ...session, shared: true }, session.headCommit)
  return badge.success ? { name: session.badgeVersion === 2 ? 'Review insights' : CHECK_NAME, message: badge.message } : null
}
