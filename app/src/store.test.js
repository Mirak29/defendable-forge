import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sessionKey, contextKey } from './store.js'

// Forge KVS key rule (limits-kvs-ce): letters, digits, ':', '.', '_', spaces, '-', '#'.
const VALID_KEY = /^(?!\s+$)[a-zA-Z0-9:._\s\-#]+$/

const where = { accountId: '557058:62828d3e-46f7', repoUuid: '{4b3e59ed-c601-4d52}', prId: 1 }

test('keys are private to one person on one pull request, and valid for Forge KVS', () => {
  assert.equal(sessionKey(where), 'session:557058:62828d3e-46f7:4b3e59ed-c601-4d52:1')
  assert.match(sessionKey(where), VALID_KEY)
  assert.match(contextKey(where), VALID_KEY)
  assert.notEqual(sessionKey(where), sessionKey({ ...where, accountId: 'someone-else' }))
})
