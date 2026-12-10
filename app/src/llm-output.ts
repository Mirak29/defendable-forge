// What comes back from the model is checked here, once, before the session
// trusts it: tool arguments are parsed, questions must point at the diff,
// statuses must be known values. Inputs are `unknown` on purpose.
import type { ChangedFile, Move, PlanQuestion, QuestionKind, Status, Summary } from './types'

export const MIN_QUESTIONS = 3
export const MAX_QUESTIONS = 10
export const STATUSES: readonly Status[] = ['clear', 'recheck', 'not_discussed']

type Raw = Record<string, unknown>
const record = (value: unknown): Raw => (value && typeof value === 'object' ? (value as Raw) : {})
const list = (value: unknown): Raw[] => (Array.isArray(value) ? value.map(record) : [])
const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '')

/** The arguments of the named tool call, whether sent as an object or JSON. */
export function toolArguments(response: unknown, name: string): Raw {
  const message = record(list(record(response).choices)[0]?.message)
  const call = list(message.tool_calls).find((c) => record(c.function).name === name)
  if (!call) throw new Error(`the model did not call ${name}`)
  const args = record(call.function).arguments
  return typeof args === 'string' ? record(JSON.parse(args)) : record(args)
}

/** Words that open a question, after "and" or "et". */
const ASKING =
  /(?:,\s*|\s)(?:and|et)\s+(?:qu['’]|(?:que|quel|quelle|quels|quelles|comment|pourquoi|combien|où|quand|est-ce|what|how|why|which|when|where|who|does|do|did|is|are|would|could|can|will)(?=[\s'’-]|$))/i

/** Two questions in one: two question marks, or a second ask after "and" / "et". */
export const isCompound = (question: string) => (question.match(/\?/g) ?? []).length > 1 || ASKING.test(question)

/** The questions of the plan in the order asked: the opener, then each kind in turn. */
function inTurns(plan: Raw): { kind: QuestionKind; q: Raw }[] {
  const lists = (['around', 'choice', 'what_if'] as const).map((kind) => list(plan[kind]).map((q) => ({ kind, q })))
  const turns = Array.from({ length: Math.max(0, ...lists.map((l) => l.length)) }, (_, i) => lists.flatMap((l) => l[i] ?? []))
  const opener = plan.opener ? [{ kind: 'opener' as const, q: record(plan.opener) }] : []
  return [...opener, ...turns.flat()]
}

/**
 * Keeps 3 to 10 questions on files of the diff; a line outside it is cleared.
 * A question that asks two things is dropped, unless fewer than 3 would remain.
 */
export function checkPlan(raw: unknown, files: ChangedFile[]): [PlanQuestion, ...PlanQuestion[]] {
  const byFile = new Map(files.map((f) => [f.file, new Set(f.lines)]))
  const onDiff = inTurns(record(raw)).filter(({ q }) => text(q.question) && typeof q.file === 'string' && byFile.has(q.file))
  const single = onDiff.filter(({ q }) => !isCompound(text(q.question)))
  const kept: PlanQuestion[] = (single.length >= MIN_QUESTIONS ? single : onDiff)
    .slice(0, MAX_QUESTIONS)
    .map(({ kind, q }, i) => {
      const file = q.file as string
      const line = typeof q.line === 'number' && byFile.get(file)?.has(q.line) ? q.line : null
      return { id: `q${i + 1}`, kind, topic: text(q.topic), file, line, question: text(q.question) }
    })
  const [first, ...rest] = kept
  if (!first || kept.length < MIN_QUESTIONS) {
    throw new Error(`the plan needs at least 3 questions on changed files, got ${kept.length}`)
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
  if (move.decision === 'follow_up' && text(move.text)) return { decision: 'follow_up', text: text(move.text) }
  return { decision: 'next', reaction: text(move.reaction) }
}

const wordCount = (value: string) => value.split(/\s+/).filter(Boolean).length

/**
 * The answer as the developer meant it: the model's correction of the
 * transcript (misheard technical words fixed), kept only if it stays about
 * as long as what was heard; otherwise the transcript itself.
 */
export function checkHeard(transcript: string, corrected: unknown): string {
  const fixed = text(corrected)
  const heard = wordCount(transcript)
  const words = wordCount(fixed)
  if (!fixed || words < heard * 0.6 - 2 || words > heard * 1.5 + 3) return transcript
  return fixed
}

/** One item per planned question, with a known status and its place in the code. */
export function checkSummary(raw: unknown, plan: PlanQuestion[]): Summary {
  const given = new Map(list(record(raw).items).map((i) => [i.questionId, i]))
  return {
    overall: text(record(raw).overall),
    items: plan.map((q) => {
      const item = given.get(q.id) ?? {}
      const status = STATUSES.find((s) => s === item.status) ?? 'not_discussed'
      return { questionId: q.id, topic: q.topic, file: q.file, line: q.line, status, note: text(item.note), quote: text(item.quote) }
    }),
  }
}
