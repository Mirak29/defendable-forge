import type { PlanQuestion, Session, SummaryItem } from '../types'
import { known, type Concept, type Signal } from './taxonomy'

// Helped, hinted or unjudged answers say nothing about what the team knows.
const unaided = (q: PlanQuestion) => !q.assisted && !q.hinted && !q.unassessed

function eligible(session: Session, item: SummaryItem): Signal | undefined {
  const q = session.plan.find(q => q.id === item.questionId)
  if (!known(q?.concept) || !unaided(q)) return
  const answers = session.turns.filter(t => t.role === 'dev' && t.questionId === q.id)
  if (!answers.length) return
  const outcome = item.status === 'recheck' ? 'open' : answers.length > 1 ? 'clarified' : 'clear'
  return { concept: q.concept, outcome }
}

function combine(prior: Signal | null | undefined, signal: Signal) {
  if (prior === undefined) return signal
  return prior?.outcome === signal.outcome ? signal : null
}

// Count a concept once. A mixed result is inconclusive, not a negative vote.
export function signalsOf(session: Session): Signal[] {
  if (session.summary?.unassessed) return []
  const byConcept = new Map<Concept, Signal | null>()
  for (const item of session.summary?.items ?? []) {
    if (item.disputed || item.status === 'not_discussed') continue
    const signal = eligible(session, item)
    if (!signal) continue
    byConcept.set(signal.concept, combine(byConcept.get(signal.concept), signal))
  }
  return [...byConcept.values()].filter((s): s is Signal => s !== null)
}
