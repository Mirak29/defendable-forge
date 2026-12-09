import { test } from 'node:test'
import assert from 'node:assert/strict'

import './fake-speech'
import { pickVoice, splitSentences } from '../static/voice'

const voice = (name: string, lang: string, localService = true) => ({ name, lang, localService })
const windowsVoices = [voice('Microsoft Paul - French (France)', 'fr-FR'), voice('Microsoft Mark - English (United States)', 'en-US')]

test('prefers a neural voice, then a Google voice, then any voice of the language', () => {
  const edge = [...windowsVoices, voice('Microsoft Denise Online (Natural) - French (France)', 'fr-FR', false)]
  assert.match(pickVoice('fr', edge)?.name ?? '', /Denise/)
  const chrome = [...windowsVoices, voice('Google français', 'fr-FR', false), voice('Google US English', 'en-US', false)]
  assert.equal(pickVoice('fr', chrome)?.name, 'Google français')
  assert.equal(pickVoice('en', chrome)?.name, 'Google US English')
  assert.match(pickVoice('fr', windowsVoices)?.name ?? '', /Paul/)
})

test('no voice for the language gives none', () => {
  assert.equal(pickVoice('fr', [voice('Microsoft Mark', 'en-US')]), null)
})

test('splits a spoken turn into sentences, keeping their punctuation', () => {
  assert.deepEqual(splitSentences("Hi! Let's go. What happens if it's slow?"), ['Hi!', "Let's go.", "What happens if it's slow?"])
  assert.deepEqual(splitSentences('No final dot'), ['No final dot'])
  assert.deepEqual(splitSentences(''), [])
})
