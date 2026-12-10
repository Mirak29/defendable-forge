import { test } from 'node:test'
import assert from 'node:assert/strict'
import { toolArguments, checkPlan, checkMove, checkSummary, checkHeard } from './llm-output'

const files = [{ file: 'src/payments/webhook.ts', lines: [9, 20, 21] }]

const response = (args: unknown) => ({
  choices: [{ finish_reason: 'tool_use', message: { tool_calls: [{ function: { name: 'plan_questions', arguments: args } }] } }],
})

test('reads tool arguments given as an object or as a JSON string', () => {
  assert.deepEqual(toolArguments(response({ a: 1 }), 'plan_questions'), { a: 1 })
  assert.deepEqual(toolArguments(response('{"a":1}'), 'plan_questions'), { a: 1 })
})

test('a response without the tool call is an error', () => {
  assert.throws(() => toolArguments({ choices: [{ message: { content: [] } }] }, 'plan_questions'), /plan_questions/)
})

test('a plan keeps 3 to 10 questions on changed files, with their own ids', () => {
  const q = (n: number, file = 'src/payments/webhook.ts') => ({ topic: `t${n}`, file, line: 20, question: `Q${n}?` })
  const plan = checkPlan({ questions: Array.from({ length: 11 }, (_, i) => q(i + 1)) }, files)
  assert.equal(plan.length, 10)
  assert.deepEqual(plan.map((p) => p.id), ['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8', 'q9', 'q10'])
  assert.throws(() => checkPlan({ questions: [q(1), q(2)] }, files), /at least 3/)
})

test('a question on a file outside the diff is dropped, a wrong line is cleared', () => {
  const plan = checkPlan(
    {
      questions: [
        { topic: 'a', file: 'src/payments/webhook.ts', line: 999, question: 'A?' },
        { topic: 'b', file: 'src/other.ts', line: 1, question: 'B?' },
        { topic: 'c', file: 'src/payments/webhook.ts', line: 9, question: 'C?' },
        { topic: 'd', file: 'src/payments/webhook.ts', line: 21, question: 'D?' },
      ],
    },
    files,
  )
  assert.deepEqual(plan.map((p) => [p.topic, p.line]), [['a', null], ['c', 9], ['d', 21]])
})

test('the corrected answer replaces the transcript when it only fixes words', () => {
  const raw = 'let me try to turn it down with hook second step'
  assert.equal(checkHeard(raw, 'The retry runs in the webhook, so it can take seconds.'), 'The retry runs in the webhook, so it can take seconds.')
})

test('a correction that adds or drops much is refused: the transcript stays', () => {
  const raw = 'the retry is in the webhook'
  assert.equal(checkHeard(raw, ''), raw)
  assert.equal(checkHeard(raw, 42), raw)
  assert.equal(checkHeard(raw, 'retry'), raw)
  const padded = `${raw} ${'and also it handles every duplicate with an idempotency key stored in the database '.repeat(2)}`
  assert.equal(checkHeard(raw, padded), raw)
})

test('a developer still mid-thought means waiting, unless waiting is no longer allowed', () => {
  assert.deepEqual(checkMove({ decision: 'wait' }), { decision: 'wait' })
  assert.deepEqual(checkMove({ decision: 'wait' }, { final: true }), { decision: 'next', reaction: '' })
})

test('a move is follow_up with text, or next with a reaction', () => {
  assert.deepEqual(checkMove({ decision: 'follow_up', text: 'Why?' }), { decision: 'follow_up', text: 'Why?' })
  assert.deepEqual(checkMove({ decision: 'next', reaction: 'Okay.' }), { decision: 'next', reaction: 'Okay.' })
  assert.deepEqual(checkMove({ decision: 'follow_up', text: '' }), { decision: 'next', reaction: '' })
  assert.deepEqual(checkMove({ decision: 'other' }), { decision: 'next', reaction: '' })
})

test('a summary keeps one known status per planned question', () => {
  const plan = [
    { id: 'q1', topic: 'retries', file: 'src/payments/webhook.ts', line: 20, question: 'A?' },
    { id: 'q2', topic: 'dedup', file: 'src/payments/webhook.ts', line: 9, question: 'B?' },
  ]
  const summary = checkSummary(
    {
      overall: 'You explained the retries.',
      items: [
        { questionId: 'q1', status: 'clear', note: 'Explained.', quote: 'it retries' },
        { questionId: 'q2', status: 'weird', note: 'Hmm.' },
        { questionId: 'q9', status: 'clear', note: 'Unknown.' },
      ],
    },
    plan,
  )
  assert.equal(summary.overall, 'You explained the retries.')
  assert.deepEqual(summary.items.map((i) => [i.questionId, i.status, i.file, i.line]), [
    ['q1', 'clear', 'src/payments/webhook.ts', 20],
    ['q2', 'not_discussed', 'src/payments/webhook.ts', 9],
  ])
})
