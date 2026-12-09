// Resolvers of the explain-back panel. Identity and the pull request always
// come from the trusted resolver context, never from the payload, so a
// person can only read and write their own session.
import Resolver from '@forge/resolver'
import api, { assumeTrustedRoute } from '@forge/api'
import { chat } from '@forge/llm'
import { kvs } from '@forge/kvs'
import { gatherContext } from './pr-context.js'
import { changedFiles } from './diff.js'
import { MODELS, TOOLS, planMessages, moveMessages, summaryMessages } from './prompts.js'
import { toolArguments, checkPlan, checkMove, checkSummary } from './llm-output.js'
import { newSession, applyMove } from './session.js'
import { sessionKey, contextKey } from './store.js'

const MAX_ANSWER_CHARS = 4000
const LANGS = ['en', 'fr']

const resolver = new Resolver()

// Where the request comes from, read from the trusted context only.
function whereFrom(context) {
  return {
    accountId: context.accountId,
    workspaceId: context.workspaceId,
    repoUuid: context.extension?.repository?.uuid,
    prId: context.extension?.pullRequest?.id,
  }
}

async function bitbucketGet(path) {
  const res = await api.asApp().requestBitbucket(assumeTrustedRoute(path))
  return { status: res.status, text: await res.text() }
}

// One model call answered through a forced tool call.
async function askTool(model, messages, tool, maxTokens) {
  const res = await chat({
    model,
    messages,
    tools: [tool],
    tool_choice: { type: 'function', function: { name: tool.function.name } },
    max_completion_tokens: maxTokens,
  })
  return toolArguments(res, tool.function.name)
}

// What the panel needs to show; the plan's file and line stay on the server.
function view(session) {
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
const safely = (fn) => async (req) => {
  try {
    return await fn(req)
  } catch (error) {
    console.error('resolver failed:', error?.message)
    return { error: String(error?.message ?? error) }
  }
}

resolver.define(
  'session:get',
  safely(async ({ context }) => ({ session: view(await kvs.get(sessionKey(whereFrom(context)))) })),
)

resolver.define(
  'session:start',
  safely(async ({ payload, context }) => {
    const where = whereFrom(context)
    const lang = LANGS.includes(payload?.lang) ? payload.lang : 'en'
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
  safely(async ({ payload, context }) => {
    const where = whereFrom(context)
    const session = await kvs.get(sessionKey(where))
    if (!session || session.status !== 'asking') return { session: view(session) }
    if (payload?.turns !== session.turns.length) return { session: view(session) }
    const answer = String(payload?.text ?? '').trim().slice(0, MAX_ANSWER_CHARS)
    if (!answer) return { error: 'Say or type an answer first.' }
    const final = payload?.final === true
    const pr = await kvs.get(contextKey(where))
    const raw = await askTool(MODELS.move, moveMessages(session, pr, answer, { final }), TOOLS.move, 1000)
    const move = checkMove(raw, { final })
    if (move.decision === 'wait') return { wait: true }
    await kvs.set(sessionKey(where), { ...session, pending: { turns: session.turns.length, answer, move } })
    return { ready: true }
  }),
)

resolver.define(
  'session:commit',
  safely(async ({ payload, context }) => {
    const where = whereFrom(context)
    const session = await kvs.get(sessionKey(where))
    const pending = session?.pending
    // Applied once, and only for the answer it was prepared for.
    if (!pending || pending.turns !== session.turns.length || pending.answer !== String(payload?.text ?? '').trim().slice(0, MAX_ANSWER_CHARS)) {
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
    const session = await kvs.get(sessionKey(where))
    if (!session || session.status !== 'summarizing') return { session: view(session) }
    const pr = await kvs.get(contextKey(where))
    const raw = await askTool(MODELS.summary, summaryMessages(session, pr), TOOLS.summary, 4000)
    const done = { ...session, status: 'done', summary: checkSummary(raw, session.plan), updatedAt: Date.now() }
    await kvs.set(sessionKey(where), done)
    return { session: view(done) }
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
