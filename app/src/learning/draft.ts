import { concepts, type Concept } from './taxonomy'

// Every brief is editorial. These examples never use a participant's code.
const briefs: Record<Concept, [string, string, string]> = {
  boundaries: ['Two services update the same order.', 'Give each state transition a single owner.', 'Draw the handoff and identify who can retry it.'],
  coupling: ['A small change breaks three callers.', 'Expose a narrow interface around the shared behavior.', 'Change one dependency and list which callers need edits.'],
  contracts: ['A response field becomes optional.', 'Document required fields and supported error responses.', 'Run a consumer example with the field omitted.'],
  compatibility: ['An old client reads a new response.', 'Prefer additive changes and plan migrations.', 'Compare the old and new client against both payloads.'],
  retries: ['A service briefly returns 503.', 'Bound attempts and delays by a total time budget. Retry only safe operations.', 'Trace each attempt and verify that the last failure does not add an unnecessary wait.'],
  timeouts: ['A caller gives up after 5 seconds. Three attempts take 2 seconds each.', 'Set a deadline for the entire operation, including waits and retries.', 'Draw the timeline. Which work is still running after the caller leaves? Test cancellation at the deadline.'],
  idempotency: ['Two copies of one event arrive together.', 'Use a stable event identifier and an atomic claim before side effects.', 'Replay the event concurrently and check that the effect happens once.'],
  transactions: ['An order is saved but its stock update fails.', 'Keep related writes in one transaction when possible. Handle external side effects separately.', 'Simulate failure after the first write. Verify which changes roll back and which require compensation.'],
  indexing: ['A lookup slows as a table grows.', 'Match indexes to actual query patterns and account for write cost.', 'Compare query plans on representative data before and after indexing.'],
  consistency: ['A user sees old data after saving.', 'Describe when a write becomes visible to readers.', 'Trace reads against the primary and a delayed replica.'],
  races: ['Two workers update the same balance.', 'Use atomic updates or version checks for concurrent writes.', 'Interleave both reads and writes and verify the final balance.'],
  locking: ['Two jobs need the same resources.', 'Acquire locks in a consistent order and keep critical sections small.', 'Draw the lock order and test concurrent completion.'],
  exceptions: ['A failed call returns an empty list.', 'Keep empty results distinguishable from failures.', 'Trace the failure to the caller and check its fallback.'],
  recovery: ['A worker stops halfway through a batch.', 'Record durable progress and make restart safe.', 'Restart after each step and compare the final result.'],
  edges: ['A count reaches its upper bound.', 'Specify inclusive and exclusive limits.', 'Test values just below, at and above each limit.'],
  integration: ['Two components pass their unit tests but disagree on dates.', 'Test the serialized boundary with realistic data.', 'Round-trip a timestamp across time zones.'],
  authorization: ['Two roles can open the same screen.', 'Check access to the requested object on the server.', 'Verify both permitted and denied operations for each role.'],
  validation: ['An optional value arrives as an empty string.', 'Validate input at the boundary and define a canonical representation.', 'Compare absent, empty and malformed values.'],
  privacy: ['A receipt contains contact information.', 'Keep only the fields necessary for the intended purpose.', 'Review a synthetic example and remove unnecessary personal fields.'],
  caching: ['A price changes while an old value is cached.', 'Define freshness requirements and an invalidation rule.', 'Test reads before and after an update and expiry.'],
  latency: ['A page waits for several independent calls.', 'Measure the critical path before optimizing.', 'Compare sequential and bounded parallel execution.'],
  logging: ['A job fails across several services.', 'Use a correlation ID and allowlisted fields.', 'Trace one synthetic request through the logs without using personal data.'],
  metrics: ['A good average hides slow requests.', 'Track distributions alongside throughput and failures.', 'Compare the median and high percentiles during a load spike.'],
  complexity: ['A function handles many special cases.', 'Separate the decision from side effects.', 'Make a decision table and check each branch.'],
  duplication: ['Two validations diverge after a rule change.', 'Share a rule when both callers have the same requirements.', 'Change one rule and compare both outcomes.'],
  conventions: ['Two modules use different naming conventions.', 'Write down the convention, its purpose and valid exceptions.', 'Compare two examples and agree on one review guideline.'],
  rules: ['A partial refund produces a fraction of a cent.', 'Agree on units, rounding and boundary cases with the domain owner.', 'Compute a half refund of 1,999 cents and confirm the expected result.'],
}

export function draft(concept: Concept, format: 'talk' | 'doc') {
  const title = concepts[concept][1]
  const [example, principle, exercise] = briefs[concept]
  if (format === 'talk') return [
    title + ' · 20 min',
    '3 min — Predict the outcome\n' + example,
    '5 min — Explain the trade-off\n' + principle,
    '8 min — Work through it together\n' + exercise,
    '4 min — Agree on a next step\nWhat should we change in our tests or documentation? Choose an owner.',
  ].join('\n\n')
  return [
    title + ' · Draft guide', 'Example\n' + example, 'Suggested approach\n' + principle,
    'Verify the behavior\n' + exercise, 'Review checklist\n• Does the change follow this principle?\n• Is the failure case covered by a test?\n• Are exceptions explained?',
    'Discuss together\nWhere might this advice fail in our system?',
    'Before publishing\nAdd the agreed team rule, one verified reference and a maintainer.',
  ].join('\n\n')
}
