// What the Defendable merge check tells reviewers. It never blocks a merge
// (the check is not required), and it says nothing until the author shares
// their result: then only that they explained this commit and which points
// they marked to revisit, never their answers or the notes.
import type { BadgePreview, Session, SummaryItem } from './types'

export type Badge = { success: boolean; message: string }

/** The merge check's name in Bitbucket; manifest.yml must say the same. */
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

/** The check's answer for the author's session and the pull request's current commit. */
export function badgeOf(session: Session | null | undefined, headCommit: string | null): Badge {
  if (!session?.shared || session.status !== 'done' || !session.summary) return { success: false, message: NOT_YET }
  if (session.headCommit !== headCommit) return { success: false, message: EARLIER }
  const explained = headCommit ? `Explained on commit ${headCommit.slice(0, 7)}.` : 'Explained.'
  return { success: true, message: `${explained} ${whereToLook(session.summary.items)}` }
}

/** What reviewers would see if the author shared this result now; null until there is a result. */
export function previewOf(session: Session): BadgePreview | null {
  if (session.status !== 'done' || !session.summary) return null
  return { name: CHECK_NAME, message: badgeOf({ ...session, shared: true }, session.headCommit).message }
}
