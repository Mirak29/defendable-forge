// The rules of one explain-back session, as pure functions.
// A session asks the planned questions in order; each answer either earns
// one short follow-up on the same question, or moves on to the next one.
// After the last question the session waits for its summary.

export const MAX_FOLLOW_UPS = 1

const LINES = {
  en: {
    opening:
      "Hi! Let's go through your pull request together. There's no wrong answer: it's only for you, nobody else sees it. Take your time.",
    closing: "Thanks for walking me through it. I'm writing your private summary now.",
  },
  fr: {
    opening:
      "Salut ! On parcourt ta pull request ensemble. Il n'y a pas de mauvaise réponse : c'est pour toi seul, personne d'autre ne le voit. Prends ton temps.",
    closing: 'Merci de m’avoir expliqué tout ça. Je prépare ton résumé privé.',
  },
}

const linesFor = (lang) => LINES[lang] ?? LINES.en

/** A new session: the opening words, then the first planned question. */
export function newSession({ id, accountId, repoUuid, prId, lang, plan, headCommit = null, now }) {
  return {
    id,
    accountId,
    repoUuid,
    prId,
    headCommit,
    lang,
    plan,
    status: 'asking',
    current: 0,
    followUps: 0,
    turns: [{ role: 'ai', text: `${linesFor(lang).opening} ${plan[0].question}`, questionId: plan[0].id, at: now }],
    summary: null,
    createdAt: now,
    updatedAt: now,
  }
}

const say = (text, questionId, at) => ({ role: 'ai', text, questionId, at })

/**
 * Records the developer's answer, then applies the interviewer's move:
 * `{ decision: 'follow_up', text }` or `{ decision: 'next', reaction }`.
 */
export function applyMove(session, answer, move, now) {
  if (session.status !== 'asking') return session
  const question = session.plan[session.current]
  const turns = [...session.turns, { role: 'dev', text: answer, questionId: question.id, at: now }]

  if (move.decision === 'follow_up' && session.followUps < MAX_FOLLOW_UPS) {
    return {
      ...session,
      followUps: session.followUps + 1,
      turns: [...turns, say(move.text, question.id, now)],
      updatedAt: now,
    }
  }

  const next = session.current + 1
  const reaction = move.decision === 'next' && move.reaction ? `${move.reaction} ` : ''
  if (next >= session.plan.length) {
    return {
      ...session,
      status: 'summarizing',
      current: next,
      followUps: 0,
      turns: [...turns, say(`${reaction}${linesFor(session.lang).closing}`, null, now)],
      updatedAt: now,
    }
  }
  const upcoming = session.plan[next]
  return {
    ...session,
    current: next,
    followUps: 0,
    turns: [...turns, say(`${reaction}${upcoming.question}`, upcoming.id, now)],
    updatedAt: now,
  }
}
