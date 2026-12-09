import { test } from 'node:test'
import assert from 'node:assert/strict'
import { finalText } from './meta-asr'

test('joins the text of each completed turn, in order', () => {
  const text = finalText([
    { sessionId: 'abc' },
    { type: 'transcript', transcript: 'the retry', final: false },
    { type: 'speechComplete', transcript: 'The retry runs in the webhook.' },
    { type: 'transcript', transcript: 'it can', final: false },
    { type: 'speechComplete', transcript: ' It can take fifteen seconds. ' },
  ])
  assert.equal(text, 'The retry runs in the webhook. It can take fifteen seconds.')
})

test('words still in progress when the stream ends are kept', () => {
  const text = finalText([
    { type: 'speechComplete', transcript: 'First part.' },
    { type: 'transcript', transcript: 'and the', final: false },
    { type: 'transcript', transcript: 'and the second part', final: false },
  ])
  assert.equal(text, 'First part. and the second part')
})

test('nothing heard gives an empty text', () => {
  assert.equal(finalText([{ sessionId: 'abc' }]), '')
})
