import { test } from 'node:test'
import assert from 'node:assert/strict'
import { badgeOf, previewOf, BADGE_NAME } from './badge'
import type { Session, SummaryItem } from './types'

const point = (topic: string, file: string, line: number | null, status: SummaryItem['status']): SummaryItem => ({
  questionId: topic,
  topic,
  file,
  line,
  status,
  note: 'a private note',
  quote: 'a private quote',
})

const done = (items: SummaryItem[], extra: Partial<Session> = {}): Session => ({
  id: 's1',
  accountId: 'author',
  repoUuid: 'repo',
  prId: 1,
  headCommit: 'a1b2c3d4e5f6',
  plan: [],
  vocabulary: [],
  status: 'done',
  current: 0,
  followUps: 0,
  turns: [],
  summary: { overall: 'a private overall', items },
  createdAt: 0,
  updatedAt: 0,
  shared: true,
  badgeVersion: 2,
  ...extra,
})

const NOT_YET = /^Not explained yet\./

test('no session, an unfinished one or an unshared one shows nothing to reviewers', () => {
  for (const session of [null, done([], { status: 'asking' }), done([], { shared: false }), done([], { shared: undefined })]) {
    const badge = badgeOf(session, 'a1b2c3d4e5f6')
    assert.equal(badge.success, false)
    assert.match(badge.message, NOT_YET)
  }
})

test('a share saved before the current format stays hidden until the author shares again', () => {
  const legacy = done([point('Retries', 'a.ts', 3, 'clear')], { badgeVersion: undefined })
  assert.equal(badgeOf(legacy, legacy.headCommit).success, false)
  assert.equal(previewOf(legacy)?.name, BADGE_NAME)
})

test('a shared explanation of the current commit names the topics explored, never the private notes', () => {
  const badge = badgeOf(
    done([
      point('Money rule for refunds', 'src/payments/webhook.ts', 26, 'recheck'),
      point('Goal of the change', 'src/payments/webhook.ts', null, 'clear'),
      point('Skipped topic', 'src/b.ts', 4, 'not_discussed'),
    ]),
    'a1b2c3d4e5f6',
  )
  assert.equal(badge.success, true)
  assert.equal(
    badge.message,
    'Commit a1b2c3d. Topics explored: Money rule for refunds (src/payments/webhook.ts:26), Goal of the change (src/payments/webhook.ts).',
  )
  assert.doesNotMatch(badge.message, /private|Skipped/)
})

test('a topic the author marked not accurate is left out', () => {
  const items = [point('Kept', 'a.ts', 1, 'clear'), { ...point('Disputed', 'a.ts', 2, 'clear'), disputed: true }]
  assert.doesNotMatch(badgeOf(done(items), 'a1b2c3d4e5f6').message, /Disputed/)
})

test('an explanation of an earlier commit asks for the new changes', () => {
  const badge = badgeOf(done([point('Goal', 'a.ts', 1, 'clear')]), 'ffffffffffff')
  assert.equal(badge.success, false)
  assert.equal(badge.message, 'The author explained an earlier commit, not the latest changes. They can explain them again in the Defendable panel.')
})

test('the author sees word for word what reviewers would see, before sharing', () => {
  const session = done([point('Money rule for refunds', 'src/payments/webhook.ts', 26, 'recheck')], { shared: false })
  assert.deepEqual(previewOf(session), {
    name: 'Explored by the author',
    message: 'Commit a1b2c3d. Topics explored: Money rule for refunds (src/payments/webhook.ts:26).',
  })
  assert.equal(previewOf(done([], { status: 'summarizing' })), null)
})

test('unknown revisions and unanswered plans cannot attest understanding', () => {
  assert.equal(badgeOf(done([point('Goal', 'a.ts', 1, 'clear')], { headCommit: null }), null).success, false)
  const skipped = done([point('Retries', 'a.ts', 3, 'not_discussed')])
  assert.equal(badgeOf(skipped, skipped.headCommit).success, false)
  assert.equal(previewOf(skipped), null)
})

test('a partial explanation says so', () => {
  const session = done([point('done', 'a.ts', 1, 'clear'), point('unknown', 'a.ts', 2, 'not_discussed')], { partial: true })
  assert.equal(previewOf(session)!.message, 'Commit a1b2c3d. Partial diff. Topics explored: done (a.ts:1).')
})
