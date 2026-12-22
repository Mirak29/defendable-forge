import { test } from 'node:test'
import assert from 'node:assert/strict'
import { planMessages, moveMessages, summaryMessages, questionCount, TOOLS, type ChatMessage } from './prompts'
import { newSession, applyMove } from './session'
import type { PlanQuestion, PrContext } from './types'

const context: PrContext = {
  title: 'Add retries',
  description: 'Handles duplicates safely.',
  headCommit: null,
  url: null,
  commits: ['feat: retry\n\nlong body'],
  docs: [{ path: 'CONTRIBUTING.md', text: 'Webhooks answer within 5 seconds.' }],
  diff: 'diff --git a/w.ts b/w.ts\n+++ b/w.ts\n@@ -0,0 +1 @@\n+retry()\n',
  related: [{ path: 'src/client.ts', why: 'imported by w.ts', text: 'It fails with a 503 during deployments.' }],
}

const contentOf = (messages: ChatMessage[], index: number) => messages[index]?.content ?? ''

test('the plan request carries the description, the rules and the numbered diff, framed as data', () => {
  const messages = planMessages(context)
  const [system, user] = [contentOf(messages, 0), contentOf(messages, 1)]
  assert.doesNotMatch(system, /\{\w+\}/)
  assert.match(user, /^<pull_request>/)
  assert.match(user, /Handles duplicates safely\./)
  assert.match(user, /Webhooks answer within 5 seconds\./)
  assert.match(user, /^1 \+retry\(\)$/m)
  assert.match(user, /^- feat: retry$/m)
})

test('the move request names the current question, whether the answer is final, and the answer', () => {
  const question = (t: string, i: number): PlanQuestion => ({ id: `q${i + 1}`, topic: t, file: 'w.ts', line: 1, question: `${t}?` })
  const plan: [PlanQuestion, ...PlanQuestion[]] = [question('a', 0), question('b', 1), question('c', 2)]
  const session = newSession({ id: 's', accountId: 'x', repoUuid: 'r', prId: 1, plan, now: 0 })
  const move = contentOf(moveMessages(session, context, 'it retries five times'), 1)
  assert.match(move, /# Current question \(q1, about w\.ts line 1: a\)/)
  assert.match(move, /^Final answer: not sure/m)
  assert.match(move, /# Words of the code \(what they may be saying\)\n\(none\)/)
  assert.match(move, /# The developer's answer\nit retries five times$/)
  assert.match(contentOf(moveMessages(session, context, 'x', { final: true }), 1), /^Final answer: yes/m)
  assert.match(contentOf(summaryMessages(session, context), 1), /- q1 \(w\.ts line 1, a\): a\?/)
})

test('every tool is a function with required fields', () => {
  for (const tool of Object.values(TOOLS)) {
    assert.equal(tool.type, 'function')
    assert.ok(tool.function.parameters.required.length > 0)
  }
})

test('the transcript keeps what the interviewer said before each question, so reactions can vary', () => {
  const question = (t: string, i: number): PlanQuestion => ({ id: `q${i + 1}`, topic: t, file: 'w.ts', line: 1, question: `${t}?` })
  const plan: [PlanQuestion, ...PlanQuestion[]] = [question('a', 0), question('b', 1), question('c', 2)]
  const opened = newSession({ id: 's', accountId: 'x', repoUuid: 'r', prId: 1, plan, now: 0 })
  const session = applyMove(opened, 'yes', { decision: 'next', reaction: 'Got it.' }, 1)
  assert.match(contentOf(moveMessages(session, context, 'no'), 1), /^Interviewer \[q2\]: Got it\. b\?$/m)
})

test('the plan request shows the existing code linked to the change and asks for a number of questions', () => {
  const [system, user] = [contentOf(planMessages(context), 0), contentOf(planMessages(context), 1)]
  assert.match(user, /^## src\/client\.ts \(imported by w\.ts\)$/m)
  assert.match(user, /It fails with a 503 during deployments\./)
  assert.match(system, /Limit including the opener: 1/)
  assert.doesNotMatch(system, /\{count\}/)
})

test('a misheard word is read as code, in the conversation and in the summary', () => {
  const plan: [PlanQuestion] = [{ id: 'q1', topic: 'Retries', file: 'w.ts', line: 1, question: 'Why retry?' }]
  const session = newSession({ id: 's', accountId: 'x', repoUuid: 'r', prId: 1, plan, vocabulary: ['webhook', 'retries'], now: 0 })
  for (const messages of [moveMessages(session, context, 'the weather tries'), summaryMessages(session, context)]) {
    assert.match(contentOf(messages, 0), /speech recognition/)
    assert.match(contentOf(messages, 1), /# Words of the code \(what they may be saying\)\nwebhook, retries\n/)
  }
})

test('a bigger change gets more questions, from 1 to 8', () => {
  const added = (n: number) => 'diff --git a/w.ts b/w.ts\n+++ b/w.ts\n@@ -0,0 +1 @@\n' + '+x\n'.repeat(n)
  assert.equal(questionCount(added(1)), 1)
  assert.equal(questionCount(added(80)), 5)
  assert.equal(questionCount(added(5000)), 8)
})

test('the plan asks for an opener, then lists by kind, allowing just the opener', () => {
  const { properties, required } = TOOLS.plan.function.parameters
  assert.deepEqual(required, ['opener', 'around', 'choice', 'what_if'])
  assert.deepEqual([properties.around.minItems, properties.choice.minItems, properties.what_if.minItems], [0, 0, 0])
})

test('asks for evidence and an assessment before deciding on a follow-up', () => {
  assert.ok(TOOLS.move.function.parameters.required.includes('assessment'))
  assert.ok(TOOLS.move.function.parameters.required.includes('evidence'))
})
