import { test } from 'node:test'
import assert from 'node:assert/strict'
import { diffLink, groupPoints } from '../static/summary'
import { COPY, micProblemOf, shortcutKey } from '../static/copy'
import type { SummaryItem } from './types'

const pr = 'https://bitbucket.org/ws/repo/pull-requests/1'

test('a summary point links to its line in the pull request diff, or to its file', () => {
  assert.equal(diffLink(pr, 'src/payments/retry.ts', 12), `${pr}/diff#Lsrc/payments/retry.tsT12`)
  assert.equal(diffLink(pr, 'src/payments/retry.ts', null), `${pr}/diff#chg-src/payments/retry.ts`)
  assert.equal(diffLink(pr, 'docs/my notes.md', null), `${pr}/diff#chg-docs/my%20notes.md`)
  assert.equal(diffLink(pr, 'a#b/c?.ts', 4), `${pr}/diff#La%23b/c%3F.tsT4`)
  assert.equal(diffLink(null, 'src/a.ts', 1), null)
})

test('the points to revisit come first, then those not discussed, then the clear ones', () => {
  const item = (questionId: string, status: SummaryItem['status']): SummaryItem => ({ questionId, status, topic: '', file: 'a.ts', line: null, note: '', quote: '' })
  const items = [item('q1', 'clear'), item('q2', 'recheck'), item('q3', 'not_discussed'), item('q4', 'recheck')]
  const groups = groupPoints(items)
  assert.deepEqual(groups.recheck.map(i => i.questionId), ['q2', 'q4'])
  assert.deepEqual(groups.not_discussed, [items[2]])
  assert.deepEqual(groups.clear, [items[0]])
  assert.deepEqual(groupPoints([]), { recheck: [], not_discussed: [], clear: [] })
})

test('each microphone failure gets a message that says what to do', () => {
  const en = COPY.mic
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

test('the developer’s own words are quoted with typographic quotation marks', () => {
  assert.equal(COPY.quote('we keep the ids'), '“we keep the ids”')
})
