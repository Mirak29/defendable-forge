// Only these fields may leave the author’s private session.
import type { BadgePreview, Session, SummaryItem } from './types'

export type Badge = { success: boolean; message: string }

/** The title reviewers and the author both see above the badge. */
export const BADGE_NAME = 'Explored by the author'

const NOT_YET = 'Not explained yet. The author can explain these changes in the Defendable panel.'
const EARLIER =
  'The author explained an earlier commit, not the latest changes. They can explain them again in the Defendable panel.'

/**
 * Reviewers see a badge only when the author shared it in the current format.
 * A share saved before that format stays hidden until the author shares again,
 * so a change of wording never discloses more than the author agreed to.
 */
export const isShared = (session: Session | null | undefined): session is Session =>
  session?.shared === true && session.badgeVersion === 2 && !session.summary?.unassessed

const place = ({ file, line }: SummaryItem) => (line === null ? file : `${file}:${line}`)

function describe(session: Session, items: SummaryItem[], head: string) {
  const topics = items.filter(i => i.status !== 'not_discussed').map(i => `${i.topic} (${place(i)})`)
  return [`Commit ${head.slice(0, 7)}.`, session.partial ? 'Partial diff.' : '', `Topics explored: ${topics.join(', ')}.`]
    .filter(Boolean)
    .join(' ')
}

/** A badge is meaningful only for the verified head and a discussed topic. */
export function badgeOf(session: Session | null | undefined, headCommit: string | null): Badge {
  if (!isShared(session) || session.status !== 'done' || !session.summary) return { success: false, message: NOT_YET }
  if (session.headCommit !== headCommit) return { success: false, message: EARLIER }
  const items = session.summary.items.filter(i => !i.disputed)
  if (!headCommit || !items.some(item => item.status !== 'not_discussed')) return { success: false, message: NOT_YET }
  return { success: true, message: describe(session, items, headCommit) }
}

/** What reviewers would see if the author shared this result now; null until there is a result. */
export function previewOf(session: Session): BadgePreview | null {
  if (session.status !== 'done' || !session.summary || session.summary.unassessed) return null
  const badge = badgeOf({ ...session, shared: true, badgeVersion: 2 }, session.headCommit)
  return badge.success ? { name: BADGE_NAME, message: badge.message } : null
}
