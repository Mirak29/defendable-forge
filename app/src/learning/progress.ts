import { aggregate, type Insight } from './aggregate'
import { dayNow, type Concept, type Contribution } from './taxonomy'

export type Progress = Partial<Record<Concept, Insight['kind'][]>>

function comparable(windows: Contribution[][]) {
  const all = windows.flat()
  const series = new Set(all.map(r => r.series))
  if (series.size !== 1 || series.has(undefined) || all.some(r => !r.size)) return false
  const shares = windows.map(rows => rows.filter(r => r.size === 'short').length / rows.length)
  return Math.max(...shares) - Math.min(...shares) <= .2
}

// Check thresholds again on the returning participants only.
function compare(windows: Contribution[][], concept: Concept, today: number) {
  const groups = windows.map(rows => new Set(rows.map(r => r.participant)))
  const all = new Set(groups.flatMap(g => [...g]))
  const stable = new Set([...all].filter(id => groups.every(g => g.has(id))))
  if (stable.size < .8 * all.size) return
  const sample = windows.map(rows => rows.filter(r => stable.has(r.participant)))
  if (!comparable(sample)) return
  const values: Insight['kind'][] = []
  for (const [i, rows] of sample.entries()) {
    const item = aggregate(rows, today - i * 30).find(x => x.concept === concept)
    if (!item || item.kind === 'mixed') return
    values.unshift(item.kind)
  }
  return values
}

// Recompute on demand so withdrawals apply to the entire history.
export function progression(rows: Contribution[], today = dayNow()) {
  const result: Progress = {}
  for (const { concept } of aggregate(rows, today).filter(x => x.period === 30)) {
    const relevant = rows.filter(r => r.signals.some(s => s.concept === concept))
    const windows = [0, 30, 60].map(offset =>
      relevant.filter(r => r.day <= today - offset && r.day > today - offset - 30))
    const pair = compare(windows.slice(0, 2), concept, today)
    if (pair) result[concept] = compare(windows, concept, today) ?? pair
  }
  return result
}
