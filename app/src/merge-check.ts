// The Defendable merge check. Bitbucket runs it when code is pushed, when a
// reviewer approves or requests changes, and when someone merges. It reads
// who wrote the pull request and its current commit, then answers with the
// author's badge (badge.ts). `get` and `load` are injected so this needs no
// network to test.
import { badgeOf, type Badge } from './badge'
import { field } from './field'
import { sessionKey } from './store'
import type { Get } from './pr-context'
import type { Session } from './types'

export type CheckDeps = { get: Get; load: (key: string) => Promise<Session | null | undefined> }

export const UNREADABLE = 'Defendable couldn’t read this pull request. Re-run the check in a moment.'

/** The pull request the event is about, or null when Bitbucket sent something else. */
function pullRequestOf(event: unknown) {
  const pr = {
    workspaceId: field(field(event, 'workspace'), 'uuid'),
    repoUuid: field(field(event, 'repository'), 'uuid'),
    prId: field(field(event, 'pullrequest'), 'id'),
  }
  const valid = typeof pr.workspaceId === 'string' && typeof pr.repoUuid === 'string' && typeof pr.prId === 'number'
  return valid ? (pr as { workspaceId: string; repoUuid: string; prId: number }) : null
}

/** Who wrote the pull request and its current commit, as Bitbucket reports them. */
async function authorAndHead(get: Get, { workspaceId, repoUuid, prId }: { workspaceId: string; repoUuid: string; prId: number }) {
  const enc = encodeURIComponent
  const res = await get(`/2.0/repositories/${enc(workspaceId)}/${enc(repoUuid)}/pullrequests/${prId}`)
  if (res.status !== 200) return null
  const json: unknown = JSON.parse(res.text)
  const author = field(field(json, 'author'), 'account_id')
  const head = field(field(field(json, 'source'), 'commit'), 'hash')
  return typeof author === 'string' ? { author, head: typeof head === 'string' ? head : null } : null
}

export async function runCheck(event: unknown, { get, load }: CheckDeps): Promise<Badge> {
  const pr = pullRequestOf(event)
  const found = pr && (await authorAndHead(get, pr))
  if (!pr || !found) return { success: false, message: UNREADABLE }
  const session = await load(sessionKey({ accountId: found.author, repoUuid: pr.repoUuid, prId: pr.prId }))
  return badgeOf(session, found.head)
}
