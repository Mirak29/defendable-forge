import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runCheck, UNREADABLE } from './merge-check'
import type { Session } from './types'

const event = { workspace: { uuid: '{ws}' }, repository: { uuid: '{repo}' }, pullrequest: { id: 7 }, trigger: { type: 'on-code-pushed' } }

const pullRequest = JSON.stringify({ author: { account_id: 'author-1' }, source: { commit: { hash: 'abc1234def' } } })

const shared: Session = {
  id: 's1',
  accountId: 'author-1',
  repoUuid: '{repo}',
  prId: 7,
  headCommit: 'abc1234def',
  plan: [],
  vocabulary: [],
  status: 'done',
  current: 0,
  followUps: 0,
  turns: [],
  summary: { overall: '', items: [] },
  createdAt: 0,
  updatedAt: 0,
  shared: true,
}

test('the check reads the author’s own session for this pull request', async () => {
  const asked: string[] = []
  const badge = await runCheck(event, {
    get: async (path) => (asked.push(path), { status: 200, text: pullRequest }),
    load: async (key) => (asked.push(key), shared),
  })
  assert.deepEqual(asked, ['/2.0/repositories/%7Bws%7D/%7Brepo%7D/pullrequests/7', 'session:author-1:repo:7'])
  assert.equal(badge.success, true)
  assert.match(badge.message, /^The author explained these changes \(commit abc1234\)\./)
})

test('an unreadable pull request or a malformed event fails the check with a way out', async () => {
  const load = async () => shared
  const notFound = await runCheck(event, { get: async () => ({ status: 404, text: '' }), load })
  const noAuthor = await runCheck(event, { get: async () => ({ status: 200, text: '{}' }), load })
  const malformed = await runCheck({ pullrequest: { id: 'x' } }, { get: async () => ({ status: 200, text: pullRequest }), load })
  for (const badge of [notFound, noAuthor, malformed]) assert.deepEqual(badge, { success: false, message: UNREADABLE })
})
