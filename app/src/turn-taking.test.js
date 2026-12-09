import { test } from 'node:test'
import assert from 'node:assert/strict'
import { endOfAnswer, SILENCE_MS, MIN_WORDS } from '../static/turn-taking.js'

test('an answer ends after a silence long enough, once it has a few words', () => {
  assert.equal(endOfAnswer({ text: 'it retries five times', lastSpeechAt: 0, now: SILENCE_MS }), true)
  assert.equal(endOfAnswer({ text: 'it retries five times', lastSpeechAt: 0, now: SILENCE_MS - 1 }), false)
})

test('a word or two is not an answer yet: silence does not send it', () => {
  const short = Array.from({ length: MIN_WORDS - 1 }, () => 'um').join(' ')
  assert.equal(endOfAnswer({ text: short, lastSpeechAt: 0, now: 60_000 }), false)
  assert.equal(endOfAnswer({ text: '', lastSpeechAt: 0, now: 60_000 }), false)
})

test('extra spaces do not count as words', () => {
  assert.equal(endOfAnswer({ text: '   it    retries   ', lastSpeechAt: 0, now: 60_000 }), false)
})
