import { test } from 'node:test'
import assert from 'node:assert/strict'
import { badgeOf, previewOf, CHECK_NAME } from './badge'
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
  ...extra,
})

const NOT_YET = /^Not explained yet\./

test('no session, an unfinished one or an unshared one fails the check without saying more', () => {
  for (const session of [null, done([], { status: 'asking' }), done([], { shared: false }), done([], { shared: undefined })]) {
    const badge = badgeOf(session, 'a1b2c3d4e5f6')
    assert.equal(badge.success, false)
    assert.match(badge.message, NOT_YET)
  }
})

test('a shared explanation of the current commit passes and names only the points to revisit', () => {
  const badge = badgeOf(
    done([
      point('Money rule for refunds', 'src/payments/webhook.ts', 26, 'recheck'),
      point('Goal of the change', 'src/payments/webhook.ts', null, 'clear'),
      point('Personal data in logs', 'src/payments/webhook.ts', 15, 'recheck'),
    ]),
    'a1b2c3d4e5f6',
  )
  assert.equal(badge.success, true)
  assert.equal(
    badge.message,
    'Explained on commit a1b2c3d. Worth a look: Money rule for refunds (src/payments/webhook.ts:26), Personal data in logs (src/payments/webhook.ts:15).',
  )
  assert.doesNotMatch(badge.message, /private|Goal/)
})

test('with nothing to revisit the badge says so', () => {
  const badge = badgeOf(done([point('Goal', 'src/a.ts', 3, 'clear')]), 'a1b2c3d4e5f6')
  assert.equal(badge.message, 'Explained on commit a1b2c3d. Nothing flagged to re-check.')
})

test('a point without a line names its file only, and a long list stays short', () => {
  const items = ['one', 'two', 'three', 'four', 'five'].map((topic) => point(topic, `src/${topic}.ts`, null, 'recheck'))
  const badge = badgeOf(done(items), 'a1b2c3d4e5f6')
  assert.match(badge.message, /Worth a look: one \(src\/one\.ts\), two \(src\/two\.ts\), three \(src\/three\.ts\), and 2 more\.$/)
})

test('an explanation of an earlier commit fails and asks for the new changes', () => {
  const badge = badgeOf(done([]), 'ffffffffffff')
  assert.equal(badge.success, false)
  assert.equal(badge.message, 'The author explained an earlier commit, not the latest changes. They can explain them again in the Defendable panel.')
})

test('the author sees word for word what reviewers would see, before sharing', () => {
  const session = done([point('Money rule for refunds', 'src/payments/webhook.ts', 26, 'recheck')], { shared: false })
  assert.deepEqual(previewOf(session), {
    name: CHECK_NAME,
    message: 'Explained on commit a1b2c3d. Worth a look: Money rule for refunds (src/payments/webhook.ts:26).',
  })
  assert.equal(CHECK_NAME, 'Explained by the author')
  assert.equal(previewOf(done([], { status: 'summarizing' })), null)
})

test('unknown revisions and unanswered plans cannot attest understanding', () => {
  assert.equal(badgeOf(done([], { headCommit: null }), null).success, false)
  const skipped = done([point('Retries', 'a.ts', 3, 'not_discussed')])
  assert.equal(badgeOf(skipped, skipped.headCommit).success, false)
  assert.equal(previewOf(skipped), null)
})

test('a partial explanation includes its limits', () => {
  const session = done([point('done','a.ts',1,'clear'), point('unknown','a.ts',2,'not_discussed')], { partial: true })
  assert.match(previewOf(session)!.message, /Partial diff/)
  assert.match(previewOf(session)!.message, /1 not discussed/)
})
