// Sessions are stored per person and per pull request, under keys built from
// the trusted resolver context. Nobody else's key can be built from a request.
import { Problem, type Session, type Where } from './types'

type Scope = Pick<Where, 'accountId' | 'repoUuid' | 'prId'>

const bare = (uuid: string) => uuid.replace(/[{}]/g, '')
const scope = ({ accountId, repoUuid, prId }: Scope) => `${accountId}:${bare(repoUuid)}:${prId}`

export const sessionKey = (where: Scope) => `session:${scope(where)}`
export const contextKey = (where: Scope) => `context:${scope(where)}`

const day = 86_400_000
export const unfinishedDays = 30
export const summaryDays = 90

// Do not rely on physical KVS deletion. Forge may return a value after expiry.
// Existing sessions get a grace period from the rollout, including a full
// withdrawal window for contributions made before we recorded their expiry.
const rollout = Date.UTC(2026, 11, 14)
function deadline(session: Session) {
  if (session.expiresAt !== undefined) return session.expiresAt
  return session.status === 'done'
    ? Math.max(rollout, session.updatedAt) + summaryDays * day
    : Math.max(rollout, session.createdAt) + unfinishedDays * day
}

export function live<T extends Session>(session?: T) {
  return session && Date.now() < deadline(session) ? session : undefined
}

export function retentionOptions(session: Session, migrating: boolean) {
  // A draft and its immutable PR context share a fixed deadline. A change
  // to a completed reflection must leave time to withdraw a new contribution.
  if (!migrating && session.status === 'done') session.expiresAt = Date.now() + summaryDays * day
  else session.expiresAt = deadline(session)
  const seconds = Math.ceil((session.expiresAt - Date.now()) / 1000)
  if (seconds <= 0) throw new Problem('conflict')
  return { ttl: { unit: 'SECONDS' as const, value: seconds } }
}
