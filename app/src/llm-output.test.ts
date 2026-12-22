import { test } from 'node:test'
import assert from 'node:assert/strict'
import { toolArguments, UnreadableReply, checkPlan, checkMove, checkSummary, isCompound } from './llm-output'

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

test('a plan keeps 1 to 8 questions on changed files, with their own ids', () => {
  const q = (n: number, file = 'src/payments/webhook.ts') => ({ topic: `t${n}`, file, line: 20, question: `Q${n}?` })
  const plan = checkPlan({ what_if: Array.from({ length: 11 }, (_, i) => q(i + 1)) }, files)
  assert.equal(plan.length, 8)
  assert.deepEqual(plan.map((p) => p.id), ['q1', 'q2', 'q3', 'q4', 'q5', 'q6', 'q7', 'q8'])
  assert.equal(checkPlan({ opener: q(1) }, files).length, 1)
  assert.throws(() => checkPlan({}, files), /at least 1/)
})

// Seen in Bitbucket on a one-line change: its only question was thrown away
// and the reflection could not start.
test('the only question of a small change is asked even when it points outside the diff', () => {
  const [first, ...rest] = checkPlan({ opener: { topic: 'Angles', file: 'src/angle.ts', line: 44, question: 'What changes for right angles?' } }, files)
  assert.deepEqual([first.question, first.file, first.line, rest.length], ['What changes for right angles?', 'src/payments/webhook.ts', null, 0])
})

test('a refused reply is described by its shape, never by its words', () => {
  const secret = 'the private words'
  const refused = (run: () => unknown) => {
    try { run() } catch (error) { return error }
  }
  const plan = refused(() => checkPlan({ opener: { topic: secret, question: '' }, what_if: [], [secret]: 1 }, files))
  assert.ok(plan instanceof UnreadableReply)
  assert.match(plan.message, /at least 1 .*\{opener:\{topic:text\(17\),question:text\(0\)\},what_if:\[0\],\?:number\}/)
  const call = refused(() => toolArguments({ choices: [{ finish_reason: 'stop', message: { content: secret } }] }, 'plan_questions'))
  assert.ok(call instanceof UnreadableReply)
  assert.match(call.message, /plan_questions .*content:text\(17\)/)
  assert.ok(!plan.message.includes(secret) && !call.message.includes(secret))
})

test('questions written as JSON text are read', () => {
  const q = (question: string) => ({ topic: 't', file: 'src/payments/webhook.ts', line: 20, question })
  const plan = checkPlan({ opener: JSON.stringify(q('A?')), what_if: JSON.stringify([q('B?')]), choice: 'none' }, files)
  assert.deepEqual(plan.map((p) => p.question), ['A?', 'B?'])
})

test('a question on a file outside the diff is dropped, a wrong line is cleared', () => {
  const plan = checkPlan(
    {
      what_if: [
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

test('a question that asks two things is compound', () => {
  assert.equal(isCompound('How is the refund computed, and what does it give for 19.99 at fifty percent?'), true)
  assert.equal(isCompound('How long does it take and what does the provider do meanwhile?'), true)
  assert.equal(isCompound('Why retry here? What else could you do?'), true)
  assert.equal(isCompound('While the retries run, what does the payment provider see?'), false)
  assert.equal(isCompound('Why keep the ids in memory and not in the database?'), false)
  assert.equal(isCompound('What happens if the payment and the refund arrive together?'), false)
})

test('a plan opens with the easy question, then takes turns: code around, a choice, what happens when', () => {
  const q = (topic: string) => ({ topic, file: 'src/payments/webhook.ts', line: 20, question: `${topic}?` })
  const plan = checkPlan({ opener: q('o'), around: [q('a1'), q('a2')], choice: [q('c1'), q('c2')], what_if: [q('w1')] }, files)
  assert.deepEqual(plan.map((p) => [p.topic, p.kind]), [
    ['o', 'opener'], ['a1', 'around'], ['c1', 'choice'], ['w1', 'what_if'], ['a2', 'around'], ['c2', 'choice'],
  ])
})

test('a question asking two things is dropped, when single questions remain', () => {
  const q = (question: string) => ({ topic: question, file: 'src/payments/webhook.ts', line: 20, question })
  const two = 'How is it computed, and what does it give?'
  const kept = checkPlan({ what_if: [q('A?'), q(two), q('B?'), q('C?')] }, files)
  assert.deepEqual(kept.map((p) => [p.id, p.question]), [['q1', 'A?'], ['q2', 'B?'], ['q3', 'C?']])
  assert.equal(checkPlan({ what_if: [q('A?'), q(two), q('B?')] }, files).length, 2)
})

test('a request for help gets an explanation rather than another question', () => {
  assert.deepEqual(checkMove({ assessment: 'unsure', decision: 'follow_up', evidence: 'The call waits.' }),
    { decision: 'next', assisted: true, reaction: 'The call waits.' })
})

test('judgements are not used as acknowledgements', () => {
  assert.deepEqual(checkMove({decision: 'next', reaction: "Thanks, that's clear."}), {decision: 'next', reaction: ''})
})

test('quotes must match the developer on the same question', () => {
  const question = { id: 'q1', topic: 'risk', file: 'a.ts', line: 1, question: 'Why?' }
  const turns = [{ role: 'dev' as const, at: 0, text: 'This is not safe.', questionId: 'q1' }]
  const quoted = (quote: string) => checkSummary({ items: [{ questionId: 'q1', quote }] }, [question], turns).items[0]?.quote
  assert.equal(quoted('This is safe.'), '')
  assert.equal(quoted('This is not safe.'), 'This is not safe.')
})
test('private reading suggestions require an exact nontrivial match in repository docs', () => {
  const plan = [{ id: 'q1', topic: 'timeouts', file: 'a', line: 1, question: 'Why?' }]
  const docs = [{ path: 'README.md', text: 'Webhooks must respond within five seconds.' }]
  const check = (excerpt: string) => checkSummary({items:[{ questionId:'q1', excerpt }]}, plan, [], docs).items[0]?.reading
  assert.deepEqual(check(docs[0]!.text), { path: 'README.md', excerpt: docs[0]!.text })
  assert.equal(check('The timeout is five minutes.'), undefined)
  assert.equal(check(''), undefined)
})

test('a question id the model repeats is replaced by the topic it stands for', () => {
  const plan = [{ id: 'q1', topic: 'Abort after three seconds', file: 'client.ts', line: 12, question: 'Why?' }]
  const summary = checkSummary({ overall: 'Your answer to q1 matched the code.', items: [{ questionId: 'q1', status: 'clear', note: 'As in q1, check q12 too.' }] }, plan)
  assert.equal(summary.overall, 'Your answer to “Abort after three seconds” matched the code.')
  assert.equal(summary.items[0]?.note, 'As in “Abort after three seconds”, check q12 too.')
})

test('code, paths and identifiers that look like question ids stay intact', () => {
  const plan = [{ id: 'q1', topic: 'Retries', file: 'client.ts', line: 12, question: 'Why?' }]
  const note = (text: string) => checkSummary({ items: [{ questionId: 'q1', status: 'clear', note: text }] }, plan).items[0]?.note
  assert.equal(note('Check q1, Q1, and the field order.q1 in the query.'), 'Check “Retries”, Q1, and the field order.q1 in the query.')
  assert.equal(note('See src/q1.ts and `select q1 from t`.'), 'See src/q1.ts and `select q1 from t`.')
  assert.equal(note('The field q1_id and q1-old stay.'), 'The field q1_id and q1-old stay.')
  assert.equal(note('That is what you said in q1.'), 'That is what you said in “Retries”.')
})
