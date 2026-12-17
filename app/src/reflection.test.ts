import { test } from 'node:test'
import assert from 'node:assert/strict'
import { COPY } from '../static/copy'

test('reflection language and private default', () => {
  assert.match(COPY.intro, /what you might have missed/i)
  assert.match(COPY.privacy, /private/)
  assert.equal(COPY.progress(1, 3), 'Topic 1 of 3')
})
