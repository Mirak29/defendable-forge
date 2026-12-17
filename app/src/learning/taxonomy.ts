// Stable v1 identifiers. Never store a model-generated label as a team topic.
export const concepts = {
  boundaries: ['Architecture', 'Service boundaries'],
  coupling: ['Architecture', 'Dependencies'],
  contracts: ['APIs', 'API contracts'],
  compatibility: ['APIs', 'Backwards compatibility'],
  retries: ['Reliability', 'Retry strategies'],
  timeouts: ['Reliability', 'Timeouts'],
  idempotency: ['Reliability', 'Idempotency'],
  transactions: ['Data', 'Transaction boundaries'],
  indexing: ['Data', 'Database indexes'],
  consistency: ['Data', 'Consistency'],
  races: ['Concurrency', 'Race conditions'],
  locking: ['Concurrency', 'Locking'],
  exceptions: ['Error handling', 'Error propagation'],
  recovery: ['Error handling', 'Recovery'],
  edges: ['Testing', 'Edge cases'],
  integration: ['Testing', 'Integration tests'],
  authorization: ['Security', 'Access control'],
  validation: ['Security', 'Input validation'],
  privacy: ['Security', 'Personal data'],
  caching: ['Performance', 'Caching'],
  latency: ['Performance', 'Latency'],
  logging: ['Observability', 'Logging'],
  metrics: ['Observability', 'Metrics'],
  complexity: ['Maintainability', 'Complexity'],
  duplication: ['Maintainability', 'Duplication'],
  conventions: ['Domain', 'Team conventions'],
  rules: ['Domain', 'Business rules'],
} as const

export type Concept = keyof typeof concepts
export const known = (id: unknown): id is Concept => typeof id === 'string' && Object.hasOwn(concepts, id)
export const outcomes = { clear: 'Clear', clarified: 'Clarified together', open: 'Worth exploring' }
export type Signal = { concept: Concept; outcome: keyof typeof outcomes }
export type Requests = Partial<Record<Concept, 'talk' | 'doc'>>
export type Receipt = { keep?: number; day: number; requests: Requests }
export type Conditions = { series?: string; size?: 'short' | 'long' }
export type Contribution = Receipt & Conditions & { participant: string; signals: Signal[] }
export const dayNow = () => Math.floor(Date.now() / 86_400_000)
export const retention = 90
