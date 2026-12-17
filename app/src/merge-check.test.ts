import { test } from 'node:test'
import assert from 'node:assert/strict'
import { panelFor, check } from './merge-check'
import { newSession } from './session'

const where = { workspaceId: 'w', repoUuid: '{repo}', prId: 7, accountId: 'reviewer' }
const q = { id: 'q', topic: 'Retries', file: 'f.ts', line: 8, question: 'Why?' }
const base = newSession({ ...where, id: 's', plan: [q], now: 0, headCommit: 'abc1234' })
const summary = { overall: 'private', items: [{ ...q, questionId: q.id, status: 'recheck' as const, note: 'private', quote: 'secret' }] }

test('only the live author badge crosses accounts, including after withdrawal and push', async () => {
  let shared = false
  let head = 'abc1234'
  const get = async () => ({ status: 200, text: JSON.stringify({ author: { account_id: 'author' }, source: { commit: { hash: head } } }) })
  const read = () => panelFor(where, get, async key => {
    assert.equal(key, 'session:author:repo:7')
    return { ...base, status: 'done', shared, summary }
  })
  assert.equal((await read()).review?.badge, null)
  shared = true
  const result = await read()
  assert.match(result.review!.badge!.message, /Retries/)
  assert.doesNotMatch(JSON.stringify(result), /private|secret/)
  shared = false
  assert.equal((await read()).review?.badge, null)
  shared = true
  head = 'def5678'
  assert.equal((await read()).review?.badge, null)
  assert.doesNotMatch(check().message, /Retries|Explained on/)
})

test('access failures never read storage', async () => {
  await assert.rejects(panelFor(where, async () => ({ status: 403, text: '' }), async () => assert.fail()))
})
