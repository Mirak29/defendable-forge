import type { Insight } from './aggregate'
import type { Concept } from './taxonomy'

const reference = new Set<Concept>(['rules', 'conventions', 'contracts', 'compatibility'])

function formatFor({ concept, kind, request }: Insight) {
  if (request) return request
  if (kind === 'open') return reference.has(concept) ? 'doc' : 'talk'
  if (kind === 'clarified') return 'doc'
}

function reason({ kind, request }: Insight) {
  if (request === 'doc') return 'Contributors requested a written guide to this topic.'
  if (request === 'talk') return 'Contributors requested a team discussion on this topic.'
  if (kind === 'clarified') return 'Follow-up questions often helped clarify this topic. A short reference could make that guidance easier to find.'
  return 'This topic often remained open at the end of a reflection. Start with a concrete example and check the assumptions together.'
}

export function recommendations(insights: Insight[]) {
  return insights.flatMap(insight => {
    const format = formatFor(insight)
    return format ? [{ ...insight, format, why: reason(insight) }] : []
  }).sort((a,b) => Number(!!b.request) - Number(!!a.request)
    || a.period - b.period || a.concept.localeCompare(b.concept)).slice(0,3)
}

export type Suggestion = ReturnType<typeof recommendations>[number]
