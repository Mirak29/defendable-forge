// Resolvers of the explain-back panel. Identity and the pull request always
// come from the trusted resolver context, never from the payload, so a
// person can only read and write their own session.
import Resolver from '@forge/resolver'
import api, { assumeTrustedRoute } from '@forge/api'
import { chat, type Prompt } from '@forge/llm'
import { kvs } from '@forge/kvs'
import { gatherContext, type Get } from './pr-context'
import { changedFiles } from './diff'
import { MODELS, TOOLS, planMessages, moveMessages, summaryMessages, type ChatMessage } from './prompts'
import { toolArguments, checkPlan, checkMove, checkSummary } from './llm-output'
import { newSession, applyMove } from './session'
import { sessionKey, contextKey } from './store'
import { transcribePcm } from './meta-asr'
import type { Lang, PrContext, Reply, Session, SessionView, Where } from './types'

const MAX_ANSWER_CHARS = 4000
const LANGS: readonly Lang[] = ['en', 'fr']

type Payload = Record<string, unknown> | undefined
type Request = { payload?: unknown; context: unknown }


const resolver = new Resolver()

const field = (value: unknown, key: string): unknown =>
  value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined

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
    throw new Error('Open Defendable from a pull request, signed in.')
  }
  return where as Where
}

const payloadOf = (payload: unknown): Payload =>
  payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : undefined

const bitbucketGet: Get = async (path) => {
  const res = await api.asApp().requestBitbucket(assumeTrustedRoute(path))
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
  return toolArguments(await chat(prompt), tool.function.name)
}

// What the panel needs to show; the plan's questions stay on the server.
function view(session: Session | undefined | null): SessionView | null {
  if (!session) return null
  return {
    id: session.id,
    status: session.status,
    lang: session.lang,
    turns: session.turns.map(({ role, text }) => ({ role, text })),
    asked: Math.min(session.current + 1, session.plan.length),
    total: session.plan.length,
    summary: session.summary,
  }
}

// Runs a resolver and turns any failure into { error } for the panel.
const safely =
  (fn: (req: Request) => Promise<Reply>) =>
  async (req: Request): Promise<Reply> => {
    try {
      return await fn(req)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      console.error('resolver failed:', message)
      return { error: message }
    }
  }

const loadSession = (where: Where) => kvs.get<Session>(sessionKey(where))
const loadContext = async (where: Where) => {
  const pr = await kvs.get<PrContext>(contextKey(where))
  if (!pr) throw new Error('The pull request context is missing: start again.')
  return pr
}
const answerOf = (payload: Payload) => String(payload?.text ?? '').trim().slice(0, MAX_ANSWER_CHARS)

resolver.define(
  'session:get',
  safely(async ({ context }) => ({ session: view(await loadSession(whereFrom(context))) })),
)

resolver.define(
  'session:start',
  safely(async ({ payload: rawPayload, context }) => {
    const payload = payloadOf(rawPayload)
    const where = whereFrom(context)
    const lang = LANGS.find((l) => l === payload?.lang) ?? 'en'
    const pr = await gatherContext(bitbucketGet, where)
    if (!pr.diff.trim()) return { error: 'This pull request has no changes to talk about.' }
    const raw = await askTool(MODELS.plan, planMessages(pr, lang), TOOLS.plan, 4000)
    const plan = checkPlan(raw, changedFiles(pr.diff))
    const session = newSession({
      id: `${Date.now()}`,
      accountId: where.accountId,
      repoUuid: where.repoUuid,
      prId: where.prId,
      lang,
      plan,
      headCommit: pr.headCommit,
      now: Date.now(),
    })
    await kvs.set(contextKey(where), pr)
    await kvs.set(sessionKey(where), session)
    return { session: view(session) }
  }),
)

// Turn-taking, as Oracle did it in Defendable 1.0: at a pause the next move
// is prepared ("think") but not yet applied. If the developer starts
// speaking again meanwhile, the panel drops it and the answer goes on; if
// not, "commit" applies exactly the move prepared for exactly that answer.
resolver.define(
  'session:think',
  safely(async ({ payload: rawPayload, context }) => {
    const payload = payloadOf(rawPayload)
    const where = whereFrom(context)
    const session = await loadSession(where)
    if (!session || session.status !== 'asking') return { session: view(session) }
    if (payload?.turns !== session.turns.length) return { session: view(session) }
    const answer = answerOf(payload)
    if (!answer) return { error: 'Say or type an answer first.' }
    const final = payload?.final === true
    const pr = await loadContext(where)
    const raw = await askTool(MODELS.move, moveMessages(session, pr, answer, { final }), TOOLS.move, 1000)
    const move = checkMove(raw, { final })
    if (move.decision === 'wait') return { wait: true }
    await kvs.set(sessionKey(where), { ...session, pending: { turns: session.turns.length, answer, move } })
    return { ready: true }
  }),
)

resolver.define(
  'session:commit',
  safely(async ({ payload: rawPayload, context }) => {
    const payload = payloadOf(rawPayload)
    const where = whereFrom(context)
    const session = await loadSession(where)
    const pending = session?.pending
    // Applied once, and only for the answer it was prepared for.
    if (!session || !pending || pending.turns !== session.turns.length || pending.answer !== answerOf(payload)) {
      return { session: view(session), stale: true }
    }
    const { pending: _, ...rest } = session
    const updated = applyMove(rest, pending.answer, pending.move, Date.now())
    await kvs.set(sessionKey(where), updated)
    return { session: view(updated) }
  }),
)

resolver.define(
  'session:summarize',
  safely(async ({ context }) => {
    const where = whereFrom(context)
    const session = await loadSession(where)
    if (!session || session.status !== 'summarizing') return { session: view(session) }
    const pr = await loadContext(where)
    const raw = await askTool(MODELS.summary, summaryMessages(session, pr), TOOLS.summary, 4000)
    const done: Session = { ...session, status: 'done', summary: checkSummary(raw, session.plan), updatedAt: Date.now() }
    await kvs.set(sessionKey(where), done)
    return { session: view(done) }
  }),
)

// Spike: transcribe a short recording with Meta (PCM 16-bit mono 24 kHz,
// base64). Answers in development only, where the key is set.
resolver.define(
  'stt:probe',
  safely(async ({ payload: rawPayload, context }) => {
    whereFrom(context)
    const payload = payloadOf(rawPayload)
    const key = process.env.MODEL_API_KEY
    if (!key) return { error: 'MODEL_API_KEY is not set for this environment.' }
    const pcm = Buffer.from(String(payload?.audio ?? ''), 'base64')
    const language = payload?.lang === 'fr' ? 'French' : 'English'
    const result = await transcribePcm(pcm, { key, language })
    return { error: `[probe] ${result.ms} ms, ${pcm.length} bytes: ${result.text || '(nothing heard)'}` }
  }),
)

resolver.define(
  'session:reset',
  safely(async ({ context }) => {
    const where = whereFrom(context)
    await kvs.delete(sessionKey(where))
    await kvs.delete(contextKey(where))
    return { session: null }
  }),
)

export const handler = resolver.getDefinitions()
