// What a pull request's reader may see: the author gets their own panel,
// everyone else only the badge the author shared for the current commit.
import { isShared, previewOf } from './badge'
import { field } from './field'
import { sessionKey } from './store'
import { requireReadable, type Get } from './pr-context'
import { Problem, type Reply, type Session, type Where } from './types'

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
  const current = isShared(session) && head && session.headCommit === head
  return { review: { badge: current ? previewOf(session) : null } }
}
