import { aggregate, type Insight } from './aggregate'
import { recommendations } from './recommendations'

// Generated on demand in the browser only. Never mixed into the repository.
export function example() {
  const rows = Array.from({ length: 12 }, (_, i) => ({ participant: String(i % 6), day: 90, requests: { timeouts: 'talk' as const },
    signals: [{ concept: 'timeouts' as const, outcome: 'open' as const }, { concept: 'contracts' as const, outcome: 'clear' as const }] }))
  return aggregate([...rows, ...rows.map(r => ({ ...r, day: 44, requests: {},
    signals: [{ concept: 'transactions' as const, outcome: 'clarified' as const }] }))], 90)
}

export function sections(insights: Insight[]) {
  const actions = recommendations(insights)
  const rest = insights.filter(i => !actions.some(action => action.concept === i.concept))
  const strengths = insights.filter(i => i.kind === 'strength')
  return { actions, strengths, other: rest.filter(i => i.kind !== 'strength') }
}
