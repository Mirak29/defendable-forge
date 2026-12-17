import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pauseToCheck, joinAnswer, PAUSE_MS, HESITATION_PAUSE_MS, MAX_WAIT_MS, MIN_WORDS } from '../static/turn-taking'

const at = (text: string, silentFor: number, waitedFor = 0) => pauseToCheck({ text, lastSpeechAt: 0, now: silentFor, waitingSince: waitedFor ? -waitedFor + silentFor : null })

test('a short pause after a few words is worth asking whether the answer is over', () => {
  assert.equal(at('it retries five times', PAUSE_MS), 'check')
  assert.equal(at('it retries five times', PAUSE_MS - 1), null)
})

test('a word or two is not an answer yet', () => {
  const short = Array.from({ length: MIN_WORDS - 1 }, () => 'it').join(' ')
  assert.equal(at(short, MAX_WAIT_MS - 1), null)
  assert.equal(at('Not sure', MAX_WAIT_MS), 'final')
  assert.equal(at('No', 60_000), 'final')
  assert.equal(at('  ', 60_000), null)
})

test('ending on a hesitation needs a longer pause', () => {
  for (const text of ['it retries because', 'it retries um', 'the webhook answers when', 'we keep the ids so']) {
    assert.equal(at(text, PAUSE_MS), null, text)
    assert.equal(at(text, HESITATION_PAUSE_MS), 'check', text)
  }
})

test('after the model said "still thinking", a long silence ends the answer anyway', () => {
  const waiting = { text: 'it retries because', lastSpeechAt: 0, now: MAX_WAIT_MS, waitingSince: 0 }
  assert.equal(pauseToCheck(waiting), 'final')
  assert.equal(pauseToCheck({ ...waiting, now: MAX_WAIT_MS - 1 }), null)
})

test('an answer resumed after a pause continues the words already there', () => {
  assert.equal(joinAnswer('so the retry', 'stops after five'), 'so the retry stops after five')
  assert.equal(joinAnswer('', 'stops'), 'stops')
  assert.equal(joinAnswer('typed text ', ''), 'typed text')
})
