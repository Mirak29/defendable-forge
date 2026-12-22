// Daily allowances for paid model calls, counted per UTC day. Forge storage
// is already separate for each installation, so the installation counter
// needs no workspace in its key. A started reflection never counts again:
// only new reflections and sample answers are charged here.
import { kvs } from '@forge/kvs'
import { Problem } from './types'

/** Our own cost budget, used unless whoever runs the app sets another one. */
export const DAILY = {
  start: { account: 5, installation: 50 },
  sample: { account: 10, installation: 100 },
}
export type Allowance = keyof typeof DAILY

/** Today's limits: "per person, per installation" from the Forge environment, or the defaults. */
export function allowance(kind: Allowance) {
  const setting = { start: process.env.DEFENDABLE_DAILY_REFLECTIONS, sample: process.env.DEFENDABLE_DAILY_SAMPLES }[kind]
  const [, account, installation] = setting?.match(/^\s*(\d+)\s*,\s*(\d+)\s*$/) ?? []
  return account && installation ? { account: Number(account), installation: Number(installation) } : DAILY[kind]
}

const LOCK_ATTEMPTS = 5
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

// Two requests for the last slot queue on one lock; the loser then sees the limit.
async function lock(key: string) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await kvs.set(key, true, { keyPolicy: 'FAIL_IF_EXISTS', ttl: { value: 60, unit: 'SECONDS' } })
    } catch {
      if (attempt === LOCK_ATTEMPTS) throw new Problem('conflict')
      await pause(100 * attempt)
    }
  }
}

/** Takes one slot of today's allowance for this account and installation, or throws "limit". */
export async function reserve(kind: Allowance, accountId: string) {
  const day = new Date().toISOString().slice(0, 10)
  const installation = `quota:${day}:${kind}`
  const account = `${installation}:${accountId}`
  const guard = `quota-lock:${day}:${kind}`
  const limits = allowance(kind)
  await lock(guard)
  try {
    const [mine, all] = await Promise.all([kvs.get<number>(account), kvs.get<number>(installation)])
    if ((mine ?? 0) >= limits.account || (all ?? 0) >= limits.installation) throw new Problem('limit')
    const ttl = { ttl: { value: 2, unit: 'DAYS' as const } }
    await kvs.transact().set(account, (mine ?? 0) + 1, undefined, ttl).set(installation, (all ?? 0) + 1, undefined, ttl).execute()
  } finally {
    await kvs.delete(guard)
  }
}
