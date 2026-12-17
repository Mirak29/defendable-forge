// A small, self-contained extract of the orders-service example. In this
// implementation even the final failure sleeps before the error is thrown.
import { newSession, applyMove } from './session'
import { previewOf } from './badge'
import type { PrContext, PlanQuestion } from './types'

export const sampleLimit = 1000
export const waits = Array.from({ length: 5 }, (_, i) => 0.5 * 2 ** i)
export const question = 'If shipping keeps failing, what happens when the payment provider sends the same event again?'
const point: PlanQuestion = {
  id: 'q1', concept: 'timeouts', topic: 'Retries and the provider deadline',
  file: 'src/payments/webhook.ts', line: 20, question,
}

export function sampleConversation(answer: string) {
  const pr: PrContext = {
    title: 'Retry shipping after payment', description: 'Retry a failed shipping request inside the payment webhook.',
    headCommit: 'de0cafe', url: null, commits: [],
    docs: [{path: 'CONTRIBUTING.md', text: 'Webhooks answer fast. The payment provider gives us 5 seconds, then retries the same event. Slow work goes to the job queue, never inline.'}],
    diff: [
      '+++ b/src/payments/webhook.ts', '@@ -19,0 +19,3 @@',
      '+if (processedEvents.has(event.id)) return 200',
      '+await withRetry(() => requestShipping({ orderId: order.id }), { attempts: 5, baseDelayMs: 500 })',
      '+processedEvents.add(event.id)',
      '+++ b/src/payments/retry.ts', '@@ -1,0 +1,8 @@',
      '+async function withRetry(fn, { attempts, baseDelayMs }) {',
      '+  let lastError',
      '+  for (let attempt = 0; attempt < attempts; attempt++) {',
      '+    try { return await fn() } catch (error) { lastError = error }',
      '+    await sleep(baseDelayMs * 2 ** attempt)',
      '+  }',
      '+  throw lastError',
      '+}',
    ].join('\n'),
  }
  const start = newSession({id:'sample', accountId:'sample', repoUuid:'sample', prId:0, plan:[point], headCommit:pr.headCommit, now:0})
  const session = applyMove(start, answer, {decision:'next', reaction:''}, 1)
  return { pr, session }
}

// The same disclosure rules as a real badge, with no publishing capability.
export function exampleBadge() {
  const { session } = sampleConversation('The event could be processed twice.')
  const item = { ...point, questionId: point.id, status: 'clear' as const, note: '', quote: '' }
  return previewOf({ ...session, status:'done', summary:{overall:'', items:[item]} })!
}
