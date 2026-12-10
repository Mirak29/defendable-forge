import { test } from 'node:test'
import assert from 'node:assert/strict'
import { diffLink, byPriority } from '../static/summary'
import { COPY, langOf, langOfLocale, micProblemOf, shortcutKey } from '../static/copy'
import type { SummaryItem } from './types'

const pr = 'https://bitbucket.org/ws/repo/pull-requests/1'

test('a summary point links to its line in the pull request diff, or to its file', () => {
  assert.equal(diffLink(pr, 'src/payments/retry.ts', 12), `${pr}/diff#Lsrc/payments/retry.tsT12`)
  assert.equal(diffLink(pr, 'src/payments/retry.ts', null), `${pr}/diff#chg-src/payments/retry.ts`)
  assert.equal(diffLink(pr, 'docs/my notes.md', null), `${pr}/diff#chg-docs/my%20notes.md`)
  assert.equal(diffLink(null, 'src/a.ts', 1), null)
})

test('the points to revisit come first, then those not discussed, then the clear ones', () => {
  const item = (questionId: string, status: SummaryItem['status']): SummaryItem => ({ questionId, status, topic: '', file: 'a.ts', line: null, note: '', quote: '' })
  const items = [item('q1', 'clear'), item('q2', 'recheck'), item('q3', 'not_discussed'), item('q4', 'recheck')]
  assert.deepEqual(byPriority(items).map((i) => i.questionId), ['q2', 'q4', 'q3', 'q1'])
})

test('the panel speaks the language of Bitbucket, English by default', () => {
  assert.equal(langOfLocale('fr-FR'), 'fr')
  assert.equal(langOfLocale('fr_CA'), 'fr')
  assert.equal(langOfLocale('en-US'), 'en')
  assert.equal(langOfLocale('de-DE'), 'en')
  assert.equal(langOfLocale(undefined), 'en')
})

test('each microphone failure gets a message that says what to do', () => {
  const en = COPY.en.mic
  assert.equal(micProblemOf('not-allowed', en), en.blocked)
  assert.equal(micProblemOf('service-not-allowed', en), en.blocked)
  assert.equal(micProblemOf('audio-capture', en), en.missing)
  assert.equal(micProblemOf('network', en), en.network)
  assert.equal(micProblemOf('language-not-supported', en), en.language)
  assert.equal(micProblemOf('bad-grammar', en), en.other)
})

test('the send shortcut is named for the platform', () => {
  assert.equal(shortcutKey('MacIntel'), '⌘+Enter')
  assert.equal(shortcutKey('Win32'), 'Ctrl+Enter')
})

test('French copy puts a non-breaking space before double punctuation', () => {
  const strings = JSON.stringify(COPY.fr)
  assert.doesNotMatch(strings, / [?:!;]/)
})

test('the developer’s own words get the quotation marks of the conversation’s language', () => {
  assert.equal(COPY.en.quote('we keep the ids'), '“we keep the ids”')
  assert.equal(COPY.fr.quote('on garde les ids'), '« on garde les ids »')
})

test('the panel follows the language Bitbucket is shown in: the browser first, then the account', () => {
  // Seen on bitbucket.org: a French browser shows Bitbucket in French while Forge passes en-US.
  assert.equal(langOf(['fr', 'fr-FR', 'en-US'], 'en-US'), 'fr')
  assert.equal(langOf(['en-GB', 'fr'], 'fr-FR'), 'en')
  assert.equal(langOf(['de-DE', 'fr-FR'], 'en-US'), 'fr')
  assert.equal(langOf(['de-DE'], 'fr-FR'), 'fr')
  assert.equal(langOf([], undefined), 'en')
})
