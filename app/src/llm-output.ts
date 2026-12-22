// What comes back from the model is checked here, once, before the session
// trusts it: tool arguments are parsed, questions must point at the diff,
// statuses must be known values. Inputs are `unknown` on purpose.
import { known } from './learning/taxonomy'
import type { ChangedFile, Move, PrContext, PlanQuestion, QuestionKind, Status, Summary, Turn } from './types'

export const MIN_QUESTIONS = 1
export const MAX_QUESTIONS = 8
export const STATUSES: readonly Status[] = ['clear', 'recheck', 'not_discussed']

type Raw = Record<string, unknown>
const record = (value: unknown): Raw => (value && typeof value === 'object' ? (value as Raw) : {})
const list = (value: unknown): Raw[] => (Array.isArray(value) ? value.map(record) : [])
const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

// The structure of a reply: field names, types and lengths. It goes to the
// logs, so it never holds a word the model wrote.
function shape(value: unknown, depth = 0): string {
  if (typeof value === 'string') return `text(${value.length})`
  if (value === null || typeof value !== 'object') return value === null ? 'null' : typeof value
  if (depth >= 5) return '…'
  const inner = (v: unknown) => shape(v, depth + 1)
  if (Array.isArray(value)) return `[${[value.length, ...value.slice(0, 1).map(inner)].join(' ')}]`
  return `{${Object.entries(value).slice(0, 12).map(([key, v]) => `${fieldName(key)}:${inner(v)}`)}}`
}

const fieldName = (key: string) => (/^\w{1,24}$/.test(key) ? key : '?')

/** A model reply we cannot use. Its message is safe to log. */
export class UnreadableReply extends Error {
  constructor(problem: string, reply: unknown) {
    super(`${problem} ${shape(reply)}`)
  }
}

/** The arguments of the named tool call, whether sent as an object or JSON. */
export function toolArguments(response: unknown, name: string): Raw {
  const message = record(list(record(response).choices)[0]?.message)
  const call = list(message.tool_calls).find((c) => record(c.function).name === name)
  if (!call) throw new UnreadableReply(`the model did not call ${name}`, response)
  const args = record(call.function).arguments
  return typeof args === 'string' ? record(JSON.parse(args)) : record(args)
}

/** Words that open a question, after "and". */
const ASKING = /(?:,\s*|\s)and\s+(?:what|how|why|which|when|where|who|does|do|did|is|are|would|could|can|will)\b/i

/** Two questions in one: two question marks, or a second ask after "and". */
export const isCompound = (question: string) => (question.match(/\?/g) ?? []).length > 1 || ASKING.test(question)

/** The questions of the plan in the order asked: the opener, then each kind in turn. */
const classification = (value: unknown) => known(value) ? { concept: value } : {}

// The model can write a nested object or list as JSON text.
function unwrapped(value: unknown): unknown {
  if (typeof value !== 'string') return value
  try {
    return JSON.parse(value)
  } catch {
    return undefined
  }
}

type Asked = { kind: QuestionKind; q: Raw }

function inTurns(plan: Raw): Asked[] {
  const lists = (['around', 'choice', 'what_if'] as const).map((kind) => list(unwrapped(plan[kind])).map((q) => ({ kind, q })))
  const turns = Array.from({ length: Math.max(0, ...lists.map((l) => l.length)) }, (_, i) => lists.flatMap((l) => l[i] ?? []))
  const opener = plan.opener ? [{ kind: 'opener' as const, q: record(unwrapped(plan.opener)) }] : []
  return [...opener, ...turns.flat()]
}

// The questions placed on a changed file. A small change may only matter in
// another file: if every question points there, they are asked from the change.
function placed(asked: Asked[], files: ChangedFile[]): Asked[] {
  const changed = new Set(files.map((f) => f.file))
  const onDiff = asked.filter(({ q }) => typeof q.file === 'string' && changed.has(q.file))
  if (onDiff.length || !files[0]) return onDiff
  const { file } = files[0]
  return asked.map(({ kind, q }) => ({ kind, q: { ...q, file, line: null } }))
}

/**
 * Keeps 1 to 8 questions on files of the diff; a line outside it is cleared.
 * A question that asks two things is dropped, when single questions exist.
 */
export function checkPlan(raw: unknown, files: ChangedFile[]): [PlanQuestion, ...PlanQuestion[]] {
  const byFile = new Map(files.map((f) => [f.file, new Set(f.lines)]))
  const onDiff = placed(inTurns(record(raw)).filter(({ q }) => text(q.question)), files)
  const single = onDiff.filter(({ q }) => !isCompound(text(q.question)))
  const kept: PlanQuestion[] = (single.length >= MIN_QUESTIONS ? single : onDiff)
    .slice(0, MAX_QUESTIONS)
    .map(({ kind, q }, i) => {
      const file = q.file as string
      const line = typeof q.line === 'number' && byFile.get(file)?.has(q.line) ? q.line : null
      return { id: `q${i + 1}`, kind, ...classification(q.concept), hint: text(q.hint).slice(0, 280), topic: text(q.topic), file, line, question: text(q.question) }
    })
  const [first, ...rest] = kept
  if (!first || kept.length < MIN_QUESTIONS) {
    throw new UnreadableReply('the plan needs at least 1 question', raw)
  }
  return [first, ...rest]
}

/**
 * The interviewer's move; anything unclear means moving on. "wait" (the
 * developer is still mid-thought) is only allowed while the answer is not final.
 */
export function checkMove(raw: unknown, { final = false } = {}): Move {
  const move = record(raw)
  if (move.decision === 'wait' && !final) return { decision: 'wait' }
  if (move.assessment === 'unsure') return { decision: 'next', assisted: true, reaction: text(move.evidence).slice(0, 350) }
  if (['contradiction', 'vague'].includes(text(move.assessment))) {
    return { decision: 'follow_up', text: text(move.text) || 'Which part of the change led you to that conclusion?' }
  }
  if (move.decision === 'follow_up' && text(move.text)) return { decision: 'follow_up', text: text(move.text) }
  const reaction = text(move.reaction)
  const neutral = /^(okay|got it|thanks|fair enough|i see|thank you)[.!]?$/i.test(reaction)
  return { decision: 'next', reaction: neutral ? reaction : '' }
}

// A help request is a private learning note, independent of any model verdict.
function summaryStatus(value: unknown): Status {
  return STATUSES.find(s => s === value) ?? 'not_discussed'
}

// The transcript labels turns with ids such as q1; the developer only knows
// topics. Only a standalone id in prose is replaced: never inside a code
// span, and never as part of a path or an identifier (order.q1, q1_id, q1.ts).
const STANDALONE_ID = /(?<![\w.`/-])[a-z]\d+(?![\w`/-]|\.\w)/g

function topicsFor(plan: PlanQuestion[]) {
  const topics = new Map(plan.map(q => [q.id, q.topic]))
  const named = (prose: string) => prose.replace(STANDALONE_ID, id => (topics.has(id) ? `“${topics.get(id)}”` : id))
  return (value: string) => value.split(/(`[^`\n]*`)/).map((part, i) => (i % 2 ? part : named(part))).join('')
}

/** One item per planned question, with a known status and its place in the code. */
export function checkSummary(raw: unknown, plan: PlanQuestion[], turns: Turn[] = [], docs: PrContext['docs'] = []): Summary {
  const given = new Map(list(record(raw).items).map((i) => [i.questionId, i]))
  const named = topicsFor(plan)
  return {
    overall: named(text(record(raw).overall)),
    items: plan.map((q) => {
      const item = given.get(q.id) ?? {}
      const status = q.assisted ? 'not_discussed' : summaryStatus(item.status)
      const words = text(item.quote)
      const exact = turns.some(t => t.role === 'dev' && t.questionId === q.id && t.text.includes(words))
      const excerpt = text(item.excerpt)
      const doc = excerpt.length >= 16 && excerpt.length <= 240 && docs.find(d => d.text.includes(excerpt))
      const source = doc ? { reading: { path: doc.path, excerpt } } : {}
      return { ...source, questionId: q.id, topic: q.topic, file: q.file, line: q.line, status, note: named(text(item.note)), quote: exact ? words : '' }
    }),
  }
}
