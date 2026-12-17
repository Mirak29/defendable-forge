import { randomUUID, createHmac } from 'node:crypto'
import { kvs, WhereConditions } from '@forge/kvs'
import { Problem, type Session } from '../types'
import { dayNow, retention, known, type Contribution, type Requests, type Signal } from './taxonomy'
import { live } from '../store'
import { signalsOf } from './signals'

// Bind the lifetime at consent. A later policy change cannot extend that grant.
export function lifetime() {
  const days = Number(process.env.DEFENDABLE_RETENTION_DAYS)
  return days === 30 || days === 60 ? days : retention
}

function active(row: {day:number;keep?:number}) {
  return row.day > dayNow() - (row.keep ?? retention)
}

export const prefix = (repo: string) => 'learning:v1:' + repo.replace(/[{}]/g, '') + ':'

async function participant(session: Session) {
  // The key stays in encrypted Forge storage. No actor lookup table is needed.
  const key = 'learning-secret-v1'
  let secret = await kvs.getSecret<string>(key)
  if (!secret) {
    try {
      await kvs.setSecret(key, randomUUID(), { keyPolicy: 'FAIL_IF_EXISTS' })
    } catch { /* A concurrent first contribution may have initialized it. */ }
    secret = await kvs.getSecret<string>(key)
  }
  if (!secret) throw new Problem('unavailable')
  return createHmac('sha256', secret).update(prefix(session.repoUuid) + session.accountId).digest('hex')
}

type StoredSession = Omit<Session, 'contribution'> & { contributionKey?: string }

export function forStorage({ contribution, ...session }: Session): StoredSession {
  return contribution ? { ...session, contributionKey: contribution.key } : session
}

export async function fromStorage(key: string): Promise<Session | undefined> {
  const stored = live(await kvs.get<StoredSession>(key))
  if (!stored) return
  const { contributionKey, ...session } = stored
  if (!contributionKey) return session
  const row = await kvs.get<Contribution>(contributionKey)
  if (!row || !active(row)) return session
  return { ...session, contribution: { key: contributionKey, keep: row.keep ?? retention, requests: row.requests, day: row.day } }
}

export function receipt(session: Session) {
  const stored = session.contribution
  if (stored && active(stored)) return { keep: stored.keep, day: stored.day, requests: stored.requests }
}

function validateRequests(input: unknown, signals: Signal[]) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Problem('conflict')
  const requests: Requests = {}
  for (const [key, value] of Object.entries(input)) {
    if (!known(key) || !signals.some(s => s.concept === key)) throw new Problem('conflict')
    if (value !== 'talk' && value !== 'doc') throw new Problem('conflict')
    requests[key] = value
  }
  return requests
}

export function consent(session: Session, preview: unknown, input: unknown): Session {
  const signals = signalsOf(session)
  if (receipt(session) || !signals.length || preview !== JSON.stringify(signals)) throw new Problem('conflict')
  const requests = validateRequests(input, signals)
  return { ...session, contribution: { key: prefix(session.repoUuid) + randomUUID(), keep: lifetime(), requests, day: dayNow() } }
}

export function withdraw({ contribution: _, ...session }: Session): Session { return session }

// Build the extra operation before locking. The existing revision check and
// transaction keep reset, withdrawal and contribution in sync across tabs.
export async function change(before: Session | null, after: Session | null) {
  const old = before?.contribution
  const next = after?.contribution
  if (old?.key === next?.key) return
  if (!after || !next) return (tx: ReturnType<typeof kvs.transact>) => tx.delete(old!.key)
  const record: Contribution = {
    ...after.conditions, keep: next.keep, participant: await participant(after), day: next.day, requests: next.requests, signals: signalsOf(after),
  }
  return (tx: ReturnType<typeof kvs.transact>) => tx.set(next.key, record, undefined, { ttl: { value: next.keep ?? retention, unit: 'DAYS' } })
}
export async function contributions(repo: string) {
  const rows = new Map<string, Contribution>()
  let cursor: string | undefined
  do {
    const query = kvs.query().where('key', WhereConditions.beginsWith(prefix(repo))).limit(100)
    if (cursor) query.cursor(cursor)
    const batch = await query.getMany<Contribution>()
    for (const {key, value} of batch.results) if (active(value)) rows.set(key, value)
    cursor = batch.nextCursor
  } while (cursor)
  return [...rows.values()]
}
