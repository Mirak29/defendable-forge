// Bitbucket caches successful checks beyond a change of consent.
// Never include a revocable topic, location or author status here.
import { previewOf } from './badge'
import { field } from './field'
import { sessionKey } from './store'
import { requireReadable, type Get } from './pr-context'
import { Problem, type Reply, type Session, type Where } from './types'

export const check = () => ({
  success: true,
  message: 'Open Defendable in the overview to see what the author has shared. This is not a code approval.',
})

export async function identity(where: Where, get: Get) {
  const enc = encodeURIComponent
  const { workspaceId, repoUuid, prId } = where
  const res = await get(`/2.0/repositories/${enc(workspaceId)}/${enc(repoUuid)}/pullrequests/${prId}`)
  requireReadable(res.status)
  const data: unknown = JSON.parse(res.text)
  const author = field(field(data, 'author'), 'account_id')
  const head = field(field(field(data, 'source'), 'commit'), 'hash')
  if (!author || typeof author !== 'string') throw new Problem('not_in_pr')
  return { author, head: typeof head === 'string' ? head : null }
}

type Read = (key: string) => Promise<Session | null | undefined>

export async function panelFor(where: Where, get: Get, load: Read): Promise<Reply> {
  const { author, head } = await identity(where, get)
  if (author === where.accountId) return { head }
  const session = await load(sessionKey({ ...where, accountId: author }))
  const current = session?.shared && head && session.headCommit === head
  return { review: { badge: current ? previewOf(session) : null } }
}
