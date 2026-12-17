import { dayNow, known, type Concept, type Contribution, type Signal } from './taxonomy'

export const minimumPeople = 5
export const minimumDiscussions = 12
type Outcome = Signal['outcome']
type Counts = Record<Outcome, number> & { total: number; talk: boolean; doc: boolean }
type Group = Map<string, Counts>
export type Insight = {
  concept: Concept
  period: 30 | 90
  kind: Exclude<Outcome, 'clear'> | 'strength' | 'mixed'
  request?: 'talk' | 'doc'
}

function groups(rows: Contribution[], today: number, days: number) {
  const topics = new Map<Concept, Group>()
  for (const { participant, day, requests, signals } of rows) {
    if (day > today || day <= today - days) continue
    for (const { concept, outcome } of signals) {
      if (!known(concept)) continue
      const group: Group = topics.get(concept) ?? new Map()
      const counts = group.get(participant) ?? { clear: 0, clarified: 0, open: 0, total: 0, talk: false, doc: false }
      counts[outcome]++
      counts.total++
      counts.talk ||= requests[concept] === 'talk'
      counts.doc ||= requests[concept] === 'doc'
      group.set(participant, counts)
      topics.set(concept, group)
    }
  }
  return topics
}

// Normalize by actual discussions of this topic within each participant,
// then average participants equally. Never send small cells or precise rates.
function supported(people: Counts[], outcome: Outcome, threshold: number) {
  if (people.filter(p => p[outcome] > 0).length < minimumPeople) return false
  return people.reduce((sum, p) => sum + p[outcome] / p.total, 0) / people.length >= threshold
}

function pattern(people: Counts[]): Insight['kind'] {
  if (supported(people, 'clear', .75)) return 'strength'
  if (supported(people, 'open', .4)) return 'open'
  if (supported(people, 'clarified', .4)) return 'clarified'
  return 'mixed'
}

function demand(people: Counts[]) {
  const doc = people.filter(p => p.doc).length
  const talk = people.filter(p => p.talk).length
  if (doc >= minimumPeople && doc >= talk) return 'doc'
  if (talk >= minimumPeople) return 'talk'
}

export function aggregate(rows: Contribution[], today = dayNow()) {
  const result = new Map<Concept, Insight>()
  for (const period of [30, 90] as const) {
    for (const [concept, group] of groups(rows, today, period)) {
      if (result.has(concept) || group.size < minimumPeople) continue
      const people = [...group.values()]
      if (people.reduce((sum, p) => sum + Math.min(p.total, 3), 0) < minimumDiscussions) continue
      result.set(concept, { concept, period, kind: pattern(people), request: demand(people) })
    }
  }
  return [...result.values()].sort((a,b) => a.concept.localeCompare(b.concept))
}
