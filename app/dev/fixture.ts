import { createRequire, Module } from 'node:module'
import type { Reply } from '../src/types'

const load = createRequire(import.meta.url)
function stub(name: string, exports: unknown) {
  const id = load.resolve(name)
  const mod = new Module(id)
  mod.loaded = true
  mod.exports = exports
  load.cache[id] = mod
}

type Request = { context: unknown; payload?: unknown }
const handlers = new Map<string, (request: Request) => Promise<Reply>>()
stub('@forge/resolver', class {
  define(name: string, handler: (request: Request) => Promise<Reply>) { handlers.set(name, handler) }
  getDefinitions() { return handlers }
})

const db = new Map<string, unknown>()
// Keep expired values in the fake store to exercise delayed Forge cleanup.
export const ttlSeconds = new Map<string, number>()
type Options = { ttl?: { unit: string; value: number } }
function transaction() {
  const ops: (() => void)[] = []
  return {
    set(key: string, value: unknown, _?: unknown, options?: Options) {
      ops.push(() => {
        db.set(key, structuredClone(value))
        const ttl = options?.ttl
        if (ttl) ttlSeconds.set(key, ttl.value * (ttl.unit === 'DAYS' ? 86400 : 1))
        else ttlSeconds.delete(key)
      })
      return this
    },
    delete(key: string) { ops.push(() => db.delete(key)); return this },
    async execute() { ops.forEach(apply => apply()) },
  }
}
const store = {
  transact: transaction,
  get: async (key: string) => structuredClone(db.get(key)),
  set: async (key: string, value: unknown, opts?: { keyPolicy?: string }) => {
    if (opts?.keyPolicy === 'FAIL_IF_EXISTS' && db.has(key)) throw Error('exists')
    db.set(key, structuredClone(value))
  },
  delete: async (key: string) => db.delete(key),
}
function query() {
  let start = '', index = 0
  return {
    where(_: string, value: string) { start = value; return this },
    cursor(value: string) { index = Number(value); return this },
    limit() { return this },
    async getMany() {
      const all = [...db].filter(([key]) => key.startsWith(start))
      const results = all.slice(index, index+7).map(([key, value]) => ({key, value}))
      return { results, nextCursor: index+7 < all.length ? String(index+7) : undefined }
    }
  }
}
stub('@forge/kvs', { WhereConditions: { beginsWith: (v: string) => v }, kvs: { ...store, query, getSecret: store.get, setSecret: store.set } })
export const deniedPRs = new Set<number>()
let head = 'abcdef01'
let addedLines = 31
function denied(path: string) {
  const id = path.match(/\/pullrequests\/(\d+)/)?.[1]
  return id !== undefined && deniedPRs.has(Number(id))
}
const requestBitbucket = async (path: string) => {
  const id = decodeURIComponent(path).match(/^\/2\.0\/repositories\/ws\/([^/]+)$/)?.[1]
  if (id) return {status: id.includes('denied') ? 403 : 200, text: async () => JSON.stringify({ uuid: id, name: id + '-service', full_name: 'ws/' + id })}
  if (denied(path)) return { status: 403, text: async () => '' }
  const team = path.match(/\/repositories\/ws\/team\/pullrequests\/(\d+)/)
  const account_id = team ? 'member-' + Number(team[1])%6 : 'author'
  const pr = { author: { account_id }, source: { commit: { hash: head } } }
  const text = path.endsWith('/README.md') ? 'Webhooks must respond within five seconds.' : path.endsWith('/diff') ? '+++ b/main.ts\n@@ -1 +1 @@\n+run()\n' + '+step()\n'.repeat(addedLines - 1) : JSON.stringify(pr)
  return { status: path.endsWith('/denied') ? 403 : 200, text: async () => text }
}
stub('@forge/api', { asUser: () => ({ requestBitbucket }), assumeTrustedRoute: (path: string) => path })

const plan = [1, 2, 3].map(i => ({ concept: ['timeouts', 'privacy', 'arbitrary'][i-1], hint: 'Trace the awaited call.', topic: 'topic ' + i, file: 'main.ts', line: 1, question: 'Question ' + i + '?' }))
const items = plan.map((_, i) => ({ questionId: 'q' + (i + 1), status: i === 1 ? 'not_discussed' : 'recheck', note: 'private', excerpt: 'Webhooks must respond within five seconds.', quote: 'made up' }))
let beforeMove = async () => {}
/** Runs inside a model call, by tool name: a test can hold the call open or make it fail. */
export const beforeModel = new Map<string, () => Promise<void>>()
const results: Record<string, unknown> = {
  plan_questions: { what_if: plan },
  ask_question: plan[0],
  next_move: { decision: 'next', reaction: 'Thanks.', heard: 'It is safe' },
  write_summary: { overall: 'private', items },
}
export let lastTokenLimit = 0
/** Every model call, by tool name, so tests can prove when nothing is paid for. */
export const modelCalls: string[] = []
stub('@forge/llm', {
  async chat({ tool_choice, max_completion_tokens }: { tool_choice: { function: { name: string } }; max_completion_tokens: number }) {
    lastTokenLimit = max_completion_tokens
    const name = tool_choice.function.name
    modelCalls.push(name)
    if (name === 'next_move') await beforeMove()
    await beforeModel.get(name)?.()
    const tool = { function: { name, arguments: results[name] } }
    return { choices: [{ message: { tool_calls: [tool] } }] }
  },
})
load('../src/index.ts')

export { handlers, db, results }
export function setHead(value: string) { head = value }
export function setAddedLines(count: number) { addedLines = count }
export function setBeforeMove(value: typeof beforeMove) { beforeMove = value }

export function fixtureContext(params: URLSearchParams, name: string) {
  setHead(params.has('pushed') ? 'fedcba98' : 'abcdef01')
  const id = Number(params.get('pr')) || 7
  const uuid = params.get('repo') ?? 'repo'
  const owner = uuid === 'team' ? 'member-' + id % 6 : 'author'
  const accountId = params.has('review') ? 'reviewer' : owner
  toggleAccess(params, id)
  if (name === 'session:get' && params.has('expired')) expire(owner, uuid, id)
  return { accountId, workspaceId: 'ws', extension: { repository: { uuid }, pullRequest: { id } } }
}

function toggleAccess(params: URLSearchParams, id: number) {
  if (params.has('deny')) deniedPRs.add(id)
  if (params.has('restore')) deniedPRs.delete(id)
}

// Emulate a stale row that Forge has not physically removed yet.
function expire(owner: string, uuid: string, id: number) {
  const saved = db.get('session:' + owner + ':' + uuid + ':' + id) as { expiresAt?: number } | undefined
  if (saved) saved.expiresAt = Date.now() - 1
}
