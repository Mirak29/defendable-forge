import { test } from 'node:test'
import assert from 'node:assert/strict'

import './fake-speech'
import { pickVoice, splitSentences } from '../static/voice'

const voice = (name: string, lang: string, localService = true) => ({ name, lang, localService })
const windowsVoices = [voice('Microsoft Hazel - English (United Kingdom)', 'en-GB'), voice('Microsoft Mark - English (United States)', 'en-US')]

test('prefers a neural voice, then a Google voice, then any English voice, American first', () => {
  const edge = [...windowsVoices, voice('Microsoft Aria Online (Natural) - English (United States)', 'en-US', false)]
  assert.match(pickVoice(edge)?.name ?? '', /Aria/)
  const chrome = [...windowsVoices, voice('Google UK English Female', 'en-GB', false), voice('Google US English', 'en-US', false)]
  assert.equal(pickVoice(chrome)?.name, 'Google US English')
  assert.match(pickVoice(windowsVoices)?.name ?? '', /Mark/)
})

test('no English voice gives none', () => {
  assert.equal(pickVoice([voice('Microsoft Katja', 'de-DE')]), null)
})

test('splits a spoken turn into sentences, keeping their punctuation', () => {
  assert.deepEqual(splitSentences("Hi! Let's go. What happens if it's slow?"), ['Hi!', "Let's go.", "What happens if it's slow?"])
  assert.deepEqual(splitSentences('No final dot'), ['No final dot'])
  assert.deepEqual(splitSentences(''), [])
})
