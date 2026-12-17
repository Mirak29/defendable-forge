// The rules of one explain-back session, as pure functions.
// A session asks the planned questions in order; each answer either earns
// one short follow-up on the same question, or moves on to the next one.
// After the last question the session waits for its summary.
import type { Move, PlanQuestion, Session, Summary, Turn } from './types'

export const MAX_FOLLOW_UPS = 1

/** Model calls a reflection may make per planned topic while the developer answers. */
export const CALLS_PER_TOPIC = 3
/** Summary attempts kept apart from the answering allowance; after them the summary is written without AI. */
export const SUMMARY_ATTEMPTS = 2
const LEGACY_BUDGET = CALLS_PER_TOPIC * 8

const callsOf = (session: Session) => session.calls ?? 0
const budgetOf = (session: Session) => session.budget ?? LEGACY_BUDGET
/** Whether a model may still judge an answer; past it, Continue moves on without one. */
export const canThink = (session: Session) => callsOf(session) < budgetOf(session)
export const canSummarize = (session: Session) => (session.summaryAttempts ?? 0) < SUMMARY_ATTEMPTS
/** The session with one more model call counted; store it before making the call. */
export const counted = (session: Session): Session => ({ ...session, calls: callsOf(session) + 1 })

const LINES = {
  opening: "Only you see your answers. Let’s explore your pull request.",
  closing: "Thanks for walking me through it. I'm writing your summary now.",
}

/** What the interviewer says aloud: its lead-in (welcome, reaction), then the question. */
export const spoken = (turn: Pick<Turn, 'lead' | 'text'>) => [turn.lead, turn.text].filter(Boolean).join(' ')

type NewSession = {
  id: string
  accountId: string
  repoUuid: string
  prId: number
  /** at least one question: guaranteed by checkPlan */
  plan: [PlanQuestion, ...PlanQuestion[]]
  vocabulary?: string[]
  headCommit?: string | null
  now: number
}

// An interviewer turn; the lead-in, when there is one, is shown apart from the question.
function say(text: string, questionId: string | null, at: number, lead = ''): Turn {
  return lead ? { role: 'ai', lead, text, questionId, at } : { role: 'ai', text, questionId, at }
}

/** A new session: the opening words, then the first planned question. */
export function newSession({ id, accountId, repoUuid, prId, plan, vocabulary = [], headCommit = null, now }: NewSession): Session {
  return {
    badgeVersion: 2,
    id,
    accountId,
    repoUuid,
    prId,
    headCommit,
    plan,
    vocabulary,
    status: 'asking',
    current: 0,
    followUps: 0,
    turns: [say(plan[0].question, plan[0].id, now, LINES.opening)],
    summary: null,
    calls: 0,
    budget: CALLS_PER_TOPIC * plan.length,
    createdAt: now,
    updatedAt: now,
  }
}

/** Records the developer's answer, then applies the interviewer's move. */
export function applyMove(session: Session, answer: string, move: Move, now: number): Session {
  const question = session.plan[session.current]
  if (session.status !== 'asking' || !question || move.decision === 'wait') return session
  const turns: Turn[] = [...session.turns, { role: 'dev', text: answer, questionId: question.id, at: now }]

  if (move.decision === 'follow_up' && session.followUps < MAX_FOLLOW_UPS) {
    return { ...session, followUps: session.followUps + 1, turns: [...turns, say(move.text, question.id, now)], updatedAt: now }
  }

  const advanced = recordAssistance(session, question, move)
  return advance(advanced, turns, move.decision === 'next' ? move.reaction.trim() : '', now)
}

function recordAssistance(session: Session, question: PlanQuestion, move: Move): Session {
  if (move.decision !== 'next' || !move.assisted) return session
  return { ...session, plan: session.plan.map(q => q.id === question.id ? { ...q, assisted: true } : q) }
}

function advance(session: Session, turns: Turn[], reaction: string, now: number): Session {
  const next = session.current + 1
  const upcoming = session.plan[next]
  if (!upcoming) {
    return {
      ...session,
      status: 'summarizing',
      current: next,
      followUps: 0,
      turns: [...turns, say(LINES.closing, null, now, reaction)],
      updatedAt: now,
    }
  }
  return {
    ...session,
    current: next,
    followUps: 0,
    turns: [...turns, say(upcoming.question, upcoming.id, now, reaction)],
    updatedAt: now,
  }
}

export function skipTopic(session: Session, now: number): Session {
  const current = session.current + 1
  const upcoming = session.plan[current]
  // Preserve the cursor (turn count) for concurrent tabs, but drop skipped answers.
  const turns = session.turns.map(t => t.questionId === session.plan[session.current]?.id ? say('', null, now) : t)
  const advanced = { ...session, current, followUps: 0, updatedAt: now, turns }
  if (upcoming) return { ...advanced, turns: [...advanced.turns, say(upcoming.question, upcoming.id, now)] }
  const result = finish(advanced, now)
  if (result.plan.length) return result
  return { ...result, status: 'done', summary: { overall: 'No topics discussed. Come back whenever you like.', items: [] } }
}

export function finish(session: Session, now: number): Session {
  const answered = new Set(session.turns.filter(t => t.role === 'dev').map(t => t.questionId))
  const plan = session.plan.filter(q => answered.has(q.id))
  return { ...session, plan, status: 'summarizing', current: plan.length, updatedAt: now }
}

/**
 * The private result when no model could write the summary: each discussed
 * topic with the author's own words, assessed by nobody.
 */
export function unassessedSummary(session: Session): Summary {
  const { plan, turns } = finish(session, 0)
  const said = (id: string) => turns.filter(t => t.role === 'dev' && t.questionId === id).map(t => t.text).join(' … ')
  return {
    unassessed: true,
    overall: 'AI could not review your answers this time. Here is what you said on each topic, for you to look back on.',
    items: plan.map(q => ({ questionId: q.id, topic: q.topic, file: q.file, line: q.line, status: 'recheck', note: 'Not reviewed by AI.', quote: said(q.id) })),
  }
}

/** Shows or hides the author's badge for reviewers; only a finished session has one. Sharing records the current format. */
export const share = (session: Session, shared: boolean, now: number): Session =>
  session.status === 'done' ? { ...session, shared, ...(shared && { badgeVersion: 2 as const }), updatedAt: now } : session
