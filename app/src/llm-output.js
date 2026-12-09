// What comes back from the model is checked here, once, before the session
// trusts it: tool arguments are parsed, questions must point at the diff,
// statuses must be known values.

export const MIN_QUESTIONS = 3
export const MAX_QUESTIONS = 5
export const STATUSES = ['clear', 'recheck', 'not_discussed']

/** The arguments of the named tool call, whether sent as an object or JSON. */
export function toolArguments(response, name) {
  const calls = response?.choices?.[0]?.message?.tool_calls ?? []
  const call = calls.find((c) => c?.function?.name === name)
  if (!call) throw new Error(`the model did not call ${name}`)
  const args = call.function.arguments
  return typeof args === 'string' ? JSON.parse(args) : args
}

const text = (value) => (typeof value === 'string' ? value.trim() : '')

/** Keeps 3 to 5 questions on files of the diff; a line outside it is cleared. */
export function checkPlan(raw, files) {
  const byFile = new Map(files.map((f) => [f.file, new Set(f.lines)]))
  const kept = (raw?.questions ?? [])
    .filter((q) => text(q.question) && byFile.has(q.file))
    .slice(0, MAX_QUESTIONS)
    .map((q, i) => ({
      id: `q${i + 1}`,
      topic: text(q.topic),
      file: q.file,
      line: byFile.get(q.file).has(q.line) ? q.line : null,
      question: text(q.question),
    }))
  if (kept.length < MIN_QUESTIONS) throw new Error(`the plan needs at least 3 questions on changed files, got ${kept.length}`)
  return kept
}

/**
 * The interviewer's move; anything unclear means moving on. "wait" (the
 * developer is still mid-thought) is only allowed while the answer is not final.
 */
export function checkMove(raw, { final = false } = {}) {
  if (raw?.decision === 'wait' && !final) return { decision: 'wait' }
  if (raw?.decision === 'follow_up' && text(raw.text)) return { decision: 'follow_up', text: text(raw.text) }
  return { decision: 'next', reaction: text(raw?.reaction) }
}

/** One item per planned question, with a known status and its place in the code. */
export function checkSummary(raw, plan) {
  const given = new Map((raw?.items ?? []).map((i) => [i.questionId, i]))
  return {
    overall: text(raw?.overall),
    items: plan.map((q) => {
      const item = given.get(q.id) ?? {}
      return {
        questionId: q.id,
        topic: q.topic,
        file: q.file,
        line: q.line,
        status: STATUSES.includes(item.status) ? item.status : 'not_discussed',
        note: text(item.note),
        quote: text(item.quote),
      }
    }),
  }
}
