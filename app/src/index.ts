// Resolvers of the explain-back panel. Identity and the pull request always
// come from the trusted resolver context, never from the payload, so a
// person can only read and write their own session.
import { resources } from './learning/actions'
import { sampleConversation, sampleLimit } from './sample'
import { meter } from './usage'
import { members, groupReport, readable } from './learning/group'
import { progression } from './learning/progress'
import { aggregate } from './learning/aggregate'
import { lifetime, forStorage, fromStorage, contributions, receipt, consent, withdraw, change } from './learning/store'
import { signalsOf } from './learning/signals'
import { randomUUID } from 'node:crypto'
import Resolver from '@forge/resolver'
import api, { assumeTrustedRoute } from '@forge/api'
import { chat, type Prompt } from '@forge/llm'
import { kvs } from '@forge/kvs'
import { requireReadable, gatherContext, type Get } from './pr-context'
import { changedFiles } from './diff'
import { MODELS, TOOLS, questionCount, planMessages, moveMessages, summaryMessages, type ChatMessage } from './prompts'
import { toolArguments, UnreadableReply, checkPlan, checkMove, checkSummary } from './llm-output'
import { vocabularyOf } from './vocabulary'
import { newSession, applyMove, finish, skipTopic, share, canThink, canSummarize, counted, unassessedSummary } from './session'
import { reserve } from './quota'
import { panelFor, identity } from './reviewer'
import { isShared, previewOf } from './badge'
import { field } from './field'
import { sessionKey, contextKey, live, retentionOptions } from './store'
import { MAX_ANSWER_CHARS, Problem, type ChangedFile, type PrContext, type Reply, type Session, type SessionView, type Where } from './types'


type Payload = Record<string, unknown> | undefined
type Request = { payload?: unknown; context: unknown }


const resolver = new Resolver()

/**
 * Where the request comes from, read once from the trusted resolver context
 * of a Bitbucket pull request panel. Anything missing stops the request.
 */
function whereFrom(context: unknown): Where {
  const extension = field(context, 'extension')
  const where = {
    accountId: field(context, 'accountId'),
    workspaceId: field(context, 'workspaceId'),
    repoUuid: field(field(extension, 'repository'), 'uuid'),
    prId: field(field(extension, 'pullRequest'), 'id'),
  }
  if (
    typeof where.accountId !== 'string' ||
    typeof where.workspaceId !== 'string' ||
    typeof where.repoUuid !== 'string' ||
    typeof where.prId !== 'number'
  ) {
    throw new Problem('not_in_pr')
  }
  return where as Where
}

const payloadOf = (payload: unknown): Payload =>
  payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : undefined

const bitbucketGet: Get = async (path) => {
  const res = await api.asUser().requestBitbucket(assumeTrustedRoute(path))
  return { status: res.status, text: await res.text() }
}

// One model call answered through a forced tool call.
async function askTool(model: string, messages: ChatMessage[], tool: (typeof TOOLS)[keyof typeof TOOLS], maxTokens: number) {
  const prompt = {
    model,
    messages,
    tools: [tool],
    tool_choice: { type: 'function', function: { name: tool.function.name } },
    max_completion_tokens: maxTokens,
  } as unknown as Prompt
  const result = await chat(prompt)
  await meter(model, result.usage)
  return toolArguments(result, tool.function.name)
}

function withReferences(session: Session) {
  const pages = resources(session.repoUuid)?.pages
  const summary = session.summary
  if (!pages || !summary) return summary
  const items = summary.items.map(item => {
    const id = session.plan.find(q => q.id === item.questionId)?.concept
    const reference = id ? pages[id] : undefined
    return reference ? { ...item, reference } : item
  })
  return { ...summary, items }
}

// What the panel needs to show; the plan's questions stay on the server.
function view(session: Session | undefined | null): SessionView | null {
  if (!session) return null
  const point = session.status === 'asking' ? session.plan[session.current] : undefined
  return {
    summaryRevision: session.status === 'done' ? session.revision : undefined,
    retentionDays: lifetime(),
    signals: signalsOf(session),
    contribution: receipt(session),
    hint: point?.hint,
    location: point && { file: point.file, line: point.line },
    followUp: session.followUps > 0,
    id: session.id,
    typed: session.typed === true,
    partial: session.partial === true,
    status: session.status,
    turns: session.turns.map(({ role, lead, text }) => (lead ? { role, lead, text } : { role, text })),
    asked: Math.min(session.current + 1, session.plan.length),
    total: session.plan.length,
    summary: withReferences(session),
    prUrl: session.prUrl ?? null,
    shared: isShared(session),
    badge: previewOf(session),
  }
}

// Runs a resolver and turns any failure into a problem the panel explains.
// Only known problems are named; the details of the others stay in the logs.
const safely =
  (fn: (req: Request) => Promise<Reply>) =>
  async (req: Request): Promise<Reply> => {
    try {
      return await fn(req)
    } catch (error) {
      if (error instanceof Problem) return { problem: error.code }
      const reason = error instanceof UnreadableReply ? error.message : error instanceof Error ? error.name : 'unknown'
      console.error('resolver failed', reason)
      return { problem: 'unexpected' }
    }
  }

const loadSession = (where: Where) => fromStorage(sessionKey(where))
const loadContext = async (where: Where) => {
  const pr = await kvs.get<PrContext>(contextKey(where))
  if (!pr) throw new Problem('session_lost')
  return pr
}
// Only hold the lock while comparing and writing. A model call can be
// arbitrarily slow and must never block a reset or resurrect an old session.
function sameRevision(current?: Session | null, expected?: Session | null) {
  return current?.id === expected?.id && current?.revision === expected?.revision
}

async function write(where: Where, expected: Session | null, next: Session | null, pr?: PrContext) {
  const key = sessionKey(where)
  const contribution = await change(expected, next)
  const lock = 'writing:' + key
  try {
    await kvs.set(lock, true, { keyPolicy: 'FAIL_IF_EXISTS', ttl: { value: 60, unit: 'SECONDS' } })
  } catch {
    throw new Problem('conflict')
  }
  try {
    const current = live(await kvs.get<Session>(key))
    if (!sameRevision(current, expected)) throw new Problem('conflict')
    const tx = kvs.transact()
    contribution?.(tx)
    if (next) {
      const options = retentionOptions(next, expected === next)
      if (pr) tx.set(contextKey(where), pr, undefined, options).delete('plan:' + key)
      if (next.status === 'done') tx.delete(contextKey(where))
      // Return the same revision to the caller that we persist in this transaction.
      next.revision = randomUUID()
      tx.set(key, forStorage(next), undefined, options)
    } else tx.delete(key).delete(contextKey(where))
    await tx.execute()
  } finally {
    await kvs.delete(lock)
  }
}

async function currentSession(where: Where, payload: unknown) {
  const current = await loadSession(where)
  const sent = payloadOf(payload)
  if (!current || current.id !== sent?.id || current.turns.length !== sent.turns) throw new Problem('conflict')
  // The turn count stops changing after completion. A tab opened before a
  // share, withdrawal or correction must review the updated summary first.
  if (current.status === 'done' && current.revision !== sent.summaryRevision) throw new Problem('conflict')
  return current
}

async function verifyHead(where: Where, session: Session) {
  const { author, head } = await identity(where, bitbucketGet)
  if (author !== where.accountId) throw new Problem('not_in_pr')
  if (!head || head !== session.headCommit) throw new Problem('outdated')
}

// An idempotent retry still delivers private text. A valid session cursor
// alone does not prove the caller can still read the PR.
async function verifiedReply(where: Where, session: Session) {
  await verifyHead(where, session)
  return { session: view(session) }
}

function answerOf(payload: Payload) {
  const answer = typeof payload?.text === 'string' ? payload.text.trim() : ''
  if (answer.length > MAX_ANSWER_CHARS) throw new Problem('too_long')
  return answer
}

resolver.define(
  'session:get',
  safely(async ({ context }) => {
    const where = whereFrom(context)
    const panel = await panelFor(where, bitbucketGet, async key => live(await kvs.get<Session>(key)))
    if (panel.review) return panel
    const session = await loadSession(where)
    // Upgrade legacy records on the author's first visit, without changing
    // consent, republishing a badge or extending the original grace period.
    if (session && session.expiresAt === undefined) {
      const pr = session.status === 'done' ? undefined : await kvs.get<PrContext>(contextKey(where))
      await write(where, session, session, pr)
    }
    return { session: ownView(session, panel.head) }
  }),
)

// The author's own reflection, hiding what belongs to an earlier commit.
function ownView(session: Session | undefined, head: string | null | undefined) {
  const own = view(session)
  if (own && (!head || session?.headCommit !== head)) {
    own.outdated = true
    own.badge = null
    own.prUrl = null
    delete own.location
  }
  return own
}

async function authorHead(where: Where) {
  const { author, head } = await identity(where, bitbucketGet)
  if (author !== where.accountId) throw new Problem('not_in_pr')
  return head
}

// A usable diff is checked before anything is charged.
async function readableChange(where: Where, head: string | null) {
  const pr = await gatherContext(bitbucketGet, where)
  if (!head || pr.headCommit !== head) throw new Problem('outdated')
  if (!pr.diff.trim()) throw new Problem('no_changes')
  const files = changedFiles(pr.diff)
  if (!files.length) throw new Problem('unsupported')
  return { pr, files, head }
}

// Only the plan is cached, so a retried start does not pay twice. Never copy
// the diff or a personal answer into it.
async function questionsFor(pr: PrContext, files: ChangedFile[]) {
  const count = questionCount(pr.diff)
  if (count > 1) {
    try {
      const plan = checkPlan(await askTool(MODELS.plan, planMessages(pr), TOOLS.plan, 4000), files)
      plan.splice(count)
      return plan
    } catch (error) {
      if (!(error instanceof UnreadableReply)) throw error
      console.warn('defendable.plan', error.message)
    }
  }
  return checkPlan({ opener: await askTool(MODELS.plan, planMessages(pr), TOOLS.question, 1000) }, files)
}

async function planFor(where: Where, { pr, files, head }: Awaited<ReturnType<typeof readableChange>>) {
  const key = 'plan:' + sessionKey(where)
  const cached = await kvs.get<{ head: string; plan: ReturnType<typeof checkPlan> }>(key)
  if (cached?.head === head) return cached.plan
  const plan = await questionsFor(pr, files)
  await kvs.set(key, { head, plan }, { ttl: { value: 1, unit: 'HOURS' } })
  return plan
}

resolver.define(
  'session:start',
  safely(async ({ context, payload }) => {
    const where = whereFrom(context)
    const head = await authorHead(where)
    const existing = await loadSession(where)
    if (existing) return { session: ownView(existing, head) }
    const release = await claim('starting:' + sessionKey(where))
    if (!release) return { working: true }
    try {
      return await started(where, head, payload)
    } finally {
      await release()
    }
  }),
)

// One start at a time per pull request. The claim expires on its own if an
// invocation dies, and is released only by its owner.
async function claim(key: string) {
  const owner = randomUUID()
  try {
    await kvs.set(key, owner, { keyPolicy: 'FAIL_IF_EXISTS', ttl: { value: 60, unit: 'SECONDS' } })
  } catch {
    return null
  }
  return async () => {
    if ((await kvs.get(key)) === owner) await kvs.delete(key)
  }
}

// A retry, a stale tab or a lost response gets the reflection that exists,
// free. A failed plan call still uses its slot, so retries stay bounded.
async function started(where: Where, head: string | null, payload: unknown): Promise<Reply> {
  const existing = await loadSession(where)
  if (existing) return { session: ownView(existing, head) }
  const change = await readableChange(where, head)
  await reserve('start', where.accountId)
  const plan = await planFor(where, change)
  const { pr } = change
  const created = newSession({
    id: randomUUID(),
    accountId: where.accountId,
    repoUuid: where.repoUuid,
    prId: where.prId,
    plan,
    vocabulary: vocabularyOf(pr.diff, pr.title),
    headCommit: pr.headCommit,
    now: Date.now(),
  })
  const conditions = { series: '1/' + Object.values(MODELS).join('/'), size: questionCount(pr.diff) <= 3 ? 'short' as const : 'long' as const }
  const session: Session = { ...created, conditions, prUrl: pr.url, partial: pr.partial === true, typed: payloadOf(payload)?.typed === true }
  await write(where, null, session, pr)
  return { session: view(session) }
}

// Past the reflection's allowance no model judges an answer, so nothing
// automatic may end it: only the developer's Continue moves on, once, and
// the topic is kept out of team trends.
async function unjudged(where: Where, session: Session, answer: string): Promise<Reply> {
  const move = { decision: 'next' as const, reaction: '' }
  await write(where, session, { ...session, pending: { final: true, turns: session.turns.length, answer, move, unassessed: true } })
  return { ready: true }
}

function reusable(session: Session, answer: string, final: boolean) {
  const pending = session.pending
  return pending?.turns === session.turns.length && pending.answer === answer && pending.final === final
}

// Turn-taking, as Oracle did it in Defendable 1.0: at a pause the next move
// is prepared ("think") but not yet applied. If the developer starts
// speaking again meanwhile, the panel drops it and the answer goes on; if
// not, "commit" applies exactly the move prepared for exactly that answer.
resolver.define(
  'session:think',
  safely(async ({ payload: rawPayload, context }) => {
    const payload = payloadOf(rawPayload)
    const where = whereFrom(context)
    const session = await currentSession(where, payload)
    if (session.status !== 'asking') return verifiedReply(where, session)
    const answer = answerOf(payload)
    if (!answer) return { problem: 'unexpected' }
    const final = payload?.final === true
    const explicit = payload?.explicit === true
    const [pr] = await Promise.all([loadContext(where), verifyHead(where, session)])
    if (reusable(session, answer, final)) return {ready:true}
    if (!canThink(session)) return explicit ? unjudged(where, session, answer) : { manual: true }
    const reserved = counted(session)
    await write(where, session, reserved)
    const raw = await askTool(MODELS.move, moveMessages(reserved, pr, answer, { final }), TOOLS.move, 1000)
    const move = checkMove(raw, { final })
    if (move.decision === 'wait') return { wait: true }
    await write(where, reserved, { ...reserved, pending: { final, turns: reserved.turns.length, answer, move } })
    return { ready: true }
  }),
)

resolver.define(
  'session:commit',
  safely(async ({ payload: rawPayload, context }) => {
    const payload = payloadOf(rawPayload)
    const where = whereFrom(context)
    const session = await currentSession(where, payload)
    const pending = session.pending
    // Applied once, and only for the answer it was prepared for.
    if (!pending || pending.turns !== session.turns.length || pending.answer !== answerOf(payload)) {
      throw new Problem('conflict')
    }
    // The source can change while the model considers a draft.
    await verifyHead(where, session)
    const { pending: _, ...rest } = session
    const marks = { ...(payload?.hinted === true && { hinted: true }), ...(pending.unassessed && { unassessed: true }) }
    if (Object.keys(marks).length) rest.plan = rest.plan.map((q, i) => (i === rest.current ? { ...q, ...marks } : q))
    const updated = applyMove(rest, pending.answer, pending.move, Date.now())
    await write(where, session, updated)
    return { session: view(updated) }
  }),
)

resolver.define('session:action', safely(async ({ context, payload }) => {
  const where = whereFrom(context)
  const current = await currentSession(where, payload)
  if (current.status !== 'asking') throw new Problem('conflict')
  await verifyHead(where, current)
  const { pending: _, ...session } = current
  const action = payloadOf(payload)?.action
  if (action !== 'finish' && action !== 'skip') throw new Problem('conflict')
  const updated = action === 'skip' ? skipTopic(session, Date.now()) : finish(session, Date.now())
  if (action === 'finish' && !updated.plan.length) throw new Problem('conflict')
  await write(where, current, updated)
  return { session: view(updated) }
}))

/** Longer than any resolver may run, so a claim always outlives its attempt. */
const CLAIM_MS = 60_000

async function completed(where: Where, session: Session, summary: Session['summary']): Promise<Reply> {
  const { workingUntil: _, ...rest } = session
  const done: Session = { ...rest, status: 'done', summary, updatedAt: Date.now() }
  await write(where, session, done)
  return { session: view(done) }
}

async function writeSummary(where: Where, reserved: Session) {
  const pr = await loadContext(where)
  const discussed = finish(reserved, Date.now())
  discussed.turns = discussed.turns.filter(t => discussed.plan.some(q => t.questionId === q.id))
  const raw = await askTool(MODELS.summary, summaryMessages(discussed, pr), TOOLS.summary, 4000)
  await verifyHead(where, reserved)
  return completed(where, reserved, checkSummary(raw, discussed.plan, discussed.turns, pr.docs))
}

// One attempt at a time: a second tab is told to wait, not charged. Only the
// attempt holding the stored revision can save its result, so a late answer
// from an expired or reset attempt is dropped. After its attempts the summary
// is written without AI, so the author always gets their answers back.
resolver.define(
  'session:summarize',
  safely(async ({ context, payload }) => {
    const where = whereFrom(context)
    const session = await currentSession(where, payload)
    if (session.status !== 'summarizing') return verifiedReply(where, session)
    if ((session.workingUntil ?? 0) > Date.now()) return { working: true }
    await verifyHead(where, session)
    if (!canSummarize(session)) return completed(where, session, unassessedSummary(session))
    const reserved = { ...session, summaryAttempts: (session.summaryAttempts ?? 0) + 1, workingUntil: Date.now() + CLAIM_MS }
    await write(where, session, reserved)
    try {
      return await writeSummary(where, reserved)
    } catch (error) {
      await write(where, reserved, { ...reserved, workingUntil: undefined }).catch(() => {})
      throw error
    }
  }),
)

resolver.define(
  'session:reset',
  safely(async ({ context, payload }) => {
    const where = whereFrom(context)
    await write(where, await currentSession(where, payload), null)
    return { session: null }
  }),
)

resolver.define('session:feedback', safely(async ({ context, payload }) => {
  const where = whereFrom(context)
  const current = await currentSession(where, payload)
  if (current.status !== 'done' || !current.summary) throw new Problem('conflict')
  await verifyHead(where, current)
  const data = payloadOf(payload)
  const summary = structuredClone(current.summary)
  if (typeof data?.useful === 'boolean') {
    summary.useful = data.useful
  } else {
    const item = summary.items.find(i => i.questionId === data?.questionId)
    if (!item || isShared(current) || typeof data?.disputed !== 'boolean') throw new Problem('conflict')
    item.disputed = data.disputed
  }
  const base = typeof data?.useful === 'boolean' ? current : withdraw(current)
  const updated = { ...base, summary, updatedAt: Date.now() }
  await write(where, current, updated)
  return { session: view(updated) }
}))

resolver.define('session:contribute', safely(async ({ context, payload }) => {
  const where = whereFrom(context)
  const current = await currentSession(where, payload)
  if (current.status !== 'done') throw new Problem('conflict')
  const data = payloadOf(payload)
  if (data?.requests !== null) {
    if (data?.retentionDays !== lifetime()) throw new Problem('conflict')
    await verifyHead(where, current)
  }
  const updated = data?.requests === null ? withdraw(current) : consent(current, data?.preview, data?.requests)
  await write(where, current, updated)
  return data?.requests === null ? {} : { session: view(updated) }
}))

// Only the PR author may publish, and only for a verified current commit.
resolver.define(
  'session:share',
  safely(async ({ payload, context }) => {
    const where = whereFrom(context)
    const session = await currentSession(where, payload)
    const publish = payloadOf(payload)?.shared === true
    if (publish) {
      await verifyHead(where, session)
      const badge = previewOf(session)
      if (!badge) throw new Problem('outdated')
      if (payloadOf(payload)?.preview !== badge.message) throw new Problem('conflict')
    }
    const updated = share(session, publish, Date.now())
    if (updated !== session) await write(where, session, updated)
    // Withdrawal remains available after access loss. Return no private
    // contents until session:get has checked the current permissions.
    return publish ? { session: view(updated) } : {}
  }),
)

// The repository page has no pull request. Its scope always comes from Forge.
function repositoryScope(context: unknown) {
  const repo = field(field(field(context, 'extension'), 'repository'), 'uuid')
  const workspace = field(context, 'workspaceId')
  const accountId = field(context, 'accountId')
  if (typeof accountId !== 'string' || !accountId || typeof workspace !== 'string' || typeof repo !== 'string') throw new Problem('access')
  return { repo, workspace, accountId }
}

// One optional, stateless answer. Never load a PR or use a session key.
// The browser cannot supply the prompt, the diff or a sharing destination.
resolver.define('sample:reflect', safely(async ({ context, payload }) => {
  const { repo, workspace, accountId } = repositoryScope(context)
  const answer = answerOf(payloadOf(payload))
  if (!answer) throw new Problem('unexpected')
  if (answer.length > sampleLimit) throw new Problem('too_long')
  await readable(bitbucketGet, workspace, repo)
  await reserve('sample', accountId)
  const { pr, session } = sampleConversation(answer)
  const raw = await askTool(MODELS.summary, summaryMessages(session, pr, 'sample'), TOOLS.summary, 2000)
  const summary = checkSummary(raw, session.plan, session.turns, pr.docs)
  return { sampleNote: summary.items[0]?.note || summary.overall }
}))

resolver.define('team:group', safely(async ({ context }) => {
  const {repo, workspace} = repositoryScope(context)
  return groupReport(bitbucketGet, workspace, repo)
}))

resolver.define('team:get', safely(async ({ context }) => {
  const {repo, workspace} = repositoryScope(context)
  const result = await readable(bitbucketGet, workspace, repo)
  const name = field(JSON.parse(result.text), 'full_name')
  // Only navigate to a Bitbucket-relative repository path, never a payload URL.
  const pullRequests = typeof name === 'string' && /^[\w-][\w.-]*\/[\w-][\w.-]*$/.test(name)
    ? '/' + name + '/pull-requests/' : undefined
  const rows = await contributions(repo)
  return { pullRequests, insights: aggregate(rows), progress: progression(rows), resources: resources(repo), group: !!members(repo), retentionDays: lifetime() }
}))

export const handler = resolver.getDefinitions()
