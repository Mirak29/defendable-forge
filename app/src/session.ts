// The rules of one explain-back session, as pure functions.
// A session asks the planned questions in order; each answer either earns
// one short follow-up on the same question, or moves on to the next one.
// After the last question the session waits for its summary.
import type { Lang, Move, PlanQuestion, Session, Turn } from './types'

export const MAX_FOLLOW_UPS = 1

const LINES: Record<Lang, { opening: string; closing: string }> = {
  en: {
    opening: "Let's go through your pull request. There are no wrong answers, and only you will see this.",
    closing: "Thanks for walking me through it. I'm writing your summary now.",
  },
  fr: {
    opening: 'On parcourt ta pull request ensemble. Il n’y a pas de mauvaise réponse, et personne d’autre que toi ne verra cet échange.',
    closing: 'Merci pour tes explications. Je rédige ton résumé.',
  },
}

/** What the interviewer says aloud: its lead-in (welcome, reaction), then the question. */
export const spoken = (turn: Pick<Turn, 'lead' | 'text'>) => [turn.lead, turn.text].filter(Boolean).join(' ')

type NewSession = {
  id: string
  accountId: string
  repoUuid: string
  prId: number
  lang: Lang
  /** at least one question: checkPlan guarantees three */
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
export function newSession({ id, accountId, repoUuid, prId, lang, plan, vocabulary = [], headCommit = null, now }: NewSession): Session {
  return {
    id,
    accountId,
    repoUuid,
    prId,
    headCommit,
    lang,
    plan,
    vocabulary,
    status: 'asking',
    current: 0,
    followUps: 0,
    turns: [say(plan[0].question, plan[0].id, now, LINES[lang].opening)],
    summary: null,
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

  const next = session.current + 1
  const reaction = move.decision === 'next' ? move.reaction.trim() : ''
  const upcoming = session.plan[next]
  if (!upcoming) {
    return {
      ...session,
      status: 'summarizing',
      current: next,
      followUps: 0,
      turns: [...turns, say(LINES[session.lang].closing, null, now, reaction)],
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
