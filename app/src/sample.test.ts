import { test } from 'node:test'
import assert from 'node:assert/strict'
import { db, handlers, lastTokenLimit } from '../dev/fixture'
import { summaryMessages } from './prompts'
import { waits, sampleConversation, exampleBadge } from './sample'

test('the example follows the five actual waits and crosses the deadline during wait four', () => {
  assert.deepEqual(waits, [0.5, 1, 2, 4, 8])
  assert.equal(waits.reduce((a,b) => a+b), 15.5)
  const { session, pr } = sampleConversation('What about delivery?')
  assert.equal(session.turns[1]?.text, 'What about delivery?')
  assert.match(pr.diff, /await sleep/)
  assert.match(exampleBadge().message, /webhook.ts:20/)
  assert.doesNotMatch(exampleBadge().message, /What about delivery|recheck/)
})

const attempt = (text: string, uuid = 'repo') => handlers.get('sample:reflect')!({
  context: { accountId: 'reader', workspaceId: 'ws', extension: { repository: { uuid } } },
  payload: { text, prId: 7, shared: true, contribute: true },
})

test('readers can try the summary engine without any stored reflection, badge or team record', async () => {
  db.set('session:reader:repo:7', 'untouched')
  const before = [...db]
  assert.deepEqual(await attempt('We might receive the same event twice.'), { sampleNote: 'private' })
  const [counters, rest] = [[...db].filter(([key]) => key.startsWith('quota:')), [...db].filter(([key]) => !key.startsWith('quota:'))]
  assert.deepEqual(rest, before)
  assert.ok(counters.every(([, value]) => value === 1))
  // Forge sometimes exhausted the original budget before completing the tool call.
  assert.ok(lastTokenLimit > 900 && lastTokenLimit <= 4000)
})

test('sample feedback checks access and bounds the answer before calling the model', async () => {
  assert.deepEqual(await attempt('   '), { problem:'unexpected' })
  assert.deepEqual(await attempt('x'.repeat(1001)), { problem:'too_long' })
  assert.deepEqual(await attempt('retry', 'denied'), { problem:'access' })
})

test('repository navigation uses only the readable Bitbucket repository returned by the server', async () => {
  const context = { accountId:'reader', workspaceId:'ws', extension:{repository:{uuid:'repo'}} }
  const data = await handlers.get('team:get')!({context, payload:{full_name:'other/repo'}})
  assert.equal(data.pullRequests, '/ws/repo/pull-requests/')
  assert.deepEqual(data.insights, [])
  context.extension.repository.uuid = 'denied'
  assert.deepEqual(await handlers.get('team:get')!({context}), {problem:'access'})
})

test('only the demo asks for feedback that complements the visible timeline and keeps the answer in user data', () => {
  const { session, pr } = sampleConversation('My example answer')
  const [instructions, data] = summaryMessages(session, pr, 'sample')
  assert.ok(instructions && data)
  assert.match(instructions.content, /timeline/)
  assert.doesNotMatch(instructions.content, /My example answer/)
  assert.match(data.content, /My example answer/)
  assert.doesNotMatch(summaryMessages(session, pr)[0]!.content, /timeline/)
})
