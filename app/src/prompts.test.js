import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planMessages, moveMessages, summaryMessages, TOOLS } from './prompts.js'
import { newSession } from './session.js'

const context = {
  title: 'Add retries',
  description: 'Handles duplicates safely.',
  commits: ['feat: retry\n\nlong body'],
  docs: [{ path: 'CONTRIBUTING.md', text: 'Webhooks answer within 5 seconds.' }],
  diff: 'diff --git a/w.ts b/w.ts\n+++ b/w.ts\n@@ -0,0 +1 @@\n+retry()\n',
}

test('the plan request carries the description, the rules and the numbered diff, framed as data', () => {
  const [system, user] = planMessages(context, 'fr')
  assert.match(system.content, /in French/)
  assert.doesNotMatch(system.content, /\{language\}/)
  assert.match(user.content, /^<pull_request>/)
  assert.match(user.content, /Handles duplicates safely\./)
  assert.match(user.content, /Webhooks answer within 5 seconds\./)
  assert.match(user.content, /^1 \+retry\(\)$/m)
  assert.match(user.content, /^- feat: retry$/m)
})

test('the move request names the current question and the answer', () => {
  const plan = ['a', 'b', 'c'].map((t, i) => ({ id: `q${i + 1}`, topic: t, file: 'w.ts', line: 1, question: `${t}?` }))
  const session = newSession({ id: 's', accountId: 'x', repoUuid: 'r', prId: 1, lang: 'en', plan, now: 0 })
  const [, user] = moveMessages(session, context, 'it retries five times')
  assert.match(user.content, /# Current question \(q1, about w\.ts line 1: a\)/)
  assert.match(user.content, /# The developer's answer\nit retries five times$/)
  const [, summary] = summaryMessages(session, context)
  assert.match(summary.content, /- q1 \(w\.ts line 1, a\): a\?/)
})

test('every tool is a function with required fields', () => {
  for (const tool of Object.values(TOOLS)) {
    assert.equal(tool.type, 'function')
    assert.ok(tool.function.parameters.required.length > 0)
  }
})
