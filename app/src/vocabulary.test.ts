import { test } from 'node:test'
import assert from 'node:assert/strict'
import { vocabularyOf, MAX_TERMS } from './vocabulary'

const diff = `diff --git a/src/payments/retry.ts b/src/payments/retry.ts
+++ b/src/payments/retry.ts
@@ -0,0 +1,3 @@
+export async function withRetry<T>(fn: () => Promise<T>, options: RetryOptions) {
+  const processedEvents = new Set<string>()
+  await requestShipping({ orderId })
 const unchangedHelper = 1
`

test('takes the words a developer would say out loud from the added code', () => {
  const terms = vocabularyOf(diff, 'Add retries and idempotency to the webhook')
  for (const word of ['retry', 'processed events', 'request shipping', 'order', 'idempotency', 'webhook']) {
    assert.ok(terms.includes(word), `${word} in ${terms.join(', ')}`)
  }
})

test('leaves out keywords of the language, short words and unchanged lines', () => {
  const terms = vocabularyOf(diff, '')
  for (const word of ['export', 'async', 'function', 'const', 'await', 'new', 'fn', 'unchanged helper']) {
    assert.ok(!terms.includes(word), `${word} should not be in ${terms.join(', ')}`)
  }
})

test('keeps a bounded list, most frequent first, without duplicates', () => {
  const many = Array.from({ length: 80 }, (_, i) => `+field${i} = ${i}`).join('\n')
  const terms = vocabularyOf(`+++ b/x.ts\n@@ -0,0 +1,80 @@\n${many}\n+retry retry retry`, '')
  assert.ok(terms.length <= MAX_TERMS)
  assert.equal(terms[0], 'retry')
  assert.equal(new Set(terms).size, terms.length)
})
