import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newSession, applyMove, spoken, MAX_FOLLOW_UPS } from './session'
import type { PlanQuestion, Session, Turn } from './types'

const plan: [PlanQuestion, ...PlanQuestion[]] = [
  { id: 'q1', topic: 'retries', file: 'src/payments/webhook.ts', line: 20, question: 'What happens if shipping is slow?' },
  { id: 'q2', topic: 'dedup', file: 'src/payments/webhook.ts', line: 9, question: 'How are duplicates avoided?' },
]

const none: Turn = { role: 'ai', text: '', questionId: null, at: 0 }
const first = (s: Session) => s.turns[0] ?? none
const last = (s: Session) => s.turns.at(-1) ?? none

const start = () => newSession({ id: 's1', accountId: 'acc', repoUuid: 'repo', prId: 1, lang: 'en', plan, now: 0 })

test('a new session opens with a short welcome, then the first planned question', () => {
  const s = start()
  assert.equal(s.status, 'asking')
  assert.equal(s.current, 0)
  assert.equal(s.turns.length, 1)
  assert.equal(first(s).role, 'ai')
  assert.equal(first(s).text, 'What happens if shipping is slow?')
  assert.match(first(s).lead ?? '', /only you/i)
  assert.equal(spoken(first(s)), `${first(s).lead} What happens if shipping is slow?`)
})

test('a follow-up stays on the same question, once at most', () => {
  let s = start()
  s = applyMove(s, 'it retries', { decision: 'follow_up', text: 'And if it is down for a minute?' }, 1)
  assert.equal(s.current, 0)
  assert.equal(last(s).text, 'And if it is down for a minute?')
  assert.equal(last(s).lead, undefined)
  s = applyMove(s, 'not sure', { decision: 'follow_up', text: 'Another one?' }, 2)
  assert.equal(s.current, 1, `after ${MAX_FOLLOW_UPS} follow-up the next question comes`)
  assert.match(last(s).text, /How are duplicates avoided\?$/)
})

test('moving on puts the short reaction before the next question', () => {
  const s = applyMove(start(), 'it retries five times', { decision: 'next', reaction: 'Got it.' }, 1)
  assert.equal(s.current, 1)
  assert.equal(last(s).lead, 'Got it.')
  assert.equal(last(s).text, 'How are duplicates avoided?')
  assert.equal(spoken(last(s)), 'Got it. How are duplicates avoided?')
})

test('the developer answer is kept, tied to the question it answers', () => {
  const s = applyMove(start(), 'it retries', { decision: 'next', reaction: '' }, 1)
  const answer = s.turns.find((t) => t.role === 'dev')
  assert.deepEqual(answer, { role: 'dev', text: 'it retries', questionId: 'q1', at: 1 })
})

test('after the last question the session waits for its summary', () => {
  let s = applyMove(start(), 'a', { decision: 'next', reaction: 'Okay.' }, 1)
  s = applyMove(s, 'b', { decision: 'next', reaction: 'Thanks.' }, 2)
  assert.equal(s.status, 'summarizing')
  assert.equal(s.current, 2)
  assert.equal(last(s).role, 'ai')
})

test('an answer to a finished session changes nothing', () => {
  let s = applyMove(start(), 'a', { decision: 'next', reaction: '' }, 1)
  s = applyMove(s, 'b', { decision: 'next', reaction: '' }, 2)
  assert.deepEqual(applyMove(s, 'c', { decision: 'next', reaction: '' }, 3), s)
})

test('the opening and closing lines follow the chosen language, without exclaiming', () => {
  const fr = newSession({ id: 's', accountId: 'a', repoUuid: 'r', prId: 1, lang: 'fr', plan, now: 0 })
  assert.match(first(fr).lead ?? '', /pull request/)
  const done = applyMove(applyMove(fr, 'a', { decision: 'next', reaction: '' }, 1), 'b', { decision: 'next', reaction: 'Bien.' }, 2)
  assert.match(last(done).text, /merci/i)
  assert.equal(last(done).lead, 'Bien.')
  for (const s of [start(), fr, done]) assert.doesNotMatch(`${spoken(first(s))} ${spoken(last(s))}`, /!/)
})
