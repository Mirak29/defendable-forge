// Paid model calls are bounded per reflection and per UTC day, and a
// started reflection can always finish. Runs the real resolvers and client.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Interview } from '../static/interview'
import { handlers, db, modelCalls } from '../dev/fixture'
import { DAILY, allowance } from './quota'

const sessionRow = (id = 7) => `session:author:repo:${id}`

function client(id = 7, accountId = 'author') {
  const context = { accountId, workspaceId: 'ws', extension: { repository: { uuid: 'repo' }, pullRequest: { id } } }
  return new Interview({
    ask: (name, payload) => handlers.get(name)!({ context, payload }),
    drafts: new Map(),
    canListen: false,
    speak: async () => assert.fail('unexpected speech'),
    askForMicrophone: async () => assert.fail('unexpected microphone'),
    stopSpeaking: () => {},
    listen: () => assert.fail('unexpected listening'),
  })
}

function fresh() {
  db.clear()
  modelCalls.length = 0
}

async function answer(panel: Interview, text = 'It is not safe') {
  panel.type(text)
  await panel.send()
  await new Promise(resolve => setImmediate(resolve))
}

const ask = (name: string, panel: Interview, extra: object, id = 7) => handlers.get(name)!({
  context: { accountId: 'author', workspaceId: 'ws', extension: { repository: { uuid: 'repo' }, pullRequest: { id } } },
  payload: { id: panel.state.session?.id, turns: panel.state.session?.turns.length, ...extra },
})

test('opening the panel costs no model call', async () => {
  fresh()
  const panel = client()
  await panel.load()
  assert.equal(panel.state.session, null)
  assert.equal(handlers.has('session:preview'), false)
  assert.deepEqual(modelCalls, [])
})

test('past its thinking allowance a reflection still advances once on Continue, and the summary still runs', async () => {
  fresh()
  const panel = client()
  await panel.start(true)
  const row = db.get(sessionRow()) as { calls: number; budget: number }
  assert.equal(row.budget, 9)
  row.calls = row.budget
  modelCalls.length = 0
  assert.deepEqual(await ask('session:think', panel, { text: 'Still thinking', final: false }), { manual: true })
  await answer(panel)
  assert.equal(panel.state.failure, null)
  assert.equal(panel.state.session?.asked, 2)
  assert.deepEqual(modelCalls, [])
  await panel.action('finish')
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(panel.getState().session?.status, 'done')
  assert.deepEqual(modelCalls, ['write_summary'])
})

test('two tabs asking for the same summary run one model call', async () => {
  fresh()
  const panel = client()
  await panel.start(true)
  await answer(panel)
  const row = db.get(sessionRow()) as { status: string }
  row.status = 'summarizing'
  modelCalls.length = 0
  const replies = await Promise.all([ask('session:summarize', panel, {}), ask('session:summarize', panel, {})])
  assert.deepEqual(modelCalls, ['write_summary'])
  assert.equal(replies.filter(r => r.session?.status === 'done').length, 1)
  assert.equal(replies.filter(r => r.problem === 'conflict').length, 1)
})

test('daily starts are limited per account and per installation, and the last slot has one winner', async () => {
  fresh()
  const saved = { ...DAILY.start }
  try {
    for (let id = 1; id <= DAILY.start.account; id++) {
      const panel = client(id)
      await panel.start(true)
      assert.equal(panel.state.failure, null)
    }
    modelCalls.length = 0
    const over = client(99)
    await over.start(true)
    assert.equal(over.state.failure?.code, 'limit')
    assert.deepEqual(modelCalls, [])

    fresh()
    DAILY.start.installation = 1
    const [a, b] = [client(1), client(2)]
    await Promise.all([a.start(true), b.start(true)])
    assert.deepEqual([a.state.failure?.code, b.state.failure?.code].sort(), ['limit', undefined].sort())
  } finally {
    Object.assign(DAILY.start, saved)
  }
})

test('a reflection that crosses midnight UTC finishes without a new start, and new starts use the new day', async t => {
  fresh()
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 17, 23, 58) })
  const panel = client()
  await panel.start(true)
  for (let id = 1; id < DAILY.start.account; id++) await client(id).start(true)
  const blocked = client(50)
  await blocked.start(true)
  assert.equal(blocked.state.failure?.code, 'limit')
  t.mock.timers.tick(5 * 60_000)
  await answer(panel)
  assert.equal(panel.state.session?.asked, 2)
  const next = client(51)
  await next.start(true)
  assert.equal(next.state.failure, null)
})

test('sample answers are limited per account per day', async () => {
  fresh()
  const sample = () => handlers.get('sample:reflect')!({
    context: { accountId: 'visitor', workspaceId: 'ws', extension: { repository: { uuid: 'repo' } } },
    payload: { text: 'We might receive the same event twice.' },
  })
  for (let i = 0; i < DAILY.sample.account; i++) assert.ok((await sample()).sampleNote)
  modelCalls.length = 0
  assert.deepEqual(await sample(), { problem: 'limit' })
  assert.deepEqual(modelCalls, [])
})

test('whoever runs the app sets the daily limits, and a wrong value keeps the defaults', async () => {
  fresh()
  const set = (value: string) => { process.env.DEFENDABLE_DAILY_REFLECTIONS = value }
  try {
    set('1, 200')
    assert.deepEqual(allowance('start'), { account: 1, installation: 200 })
    assert.deepEqual(allowance('sample'), DAILY.sample)
    await client(1).start(true)
    const second = client(2)
    await second.start(true)
    assert.equal(second.state.failure?.code, 'limit')
    for (const wrong of ['', '20', '20,', '-1,50', 'none', '1.5,50', '5,50,500']) {
      set(wrong)
      assert.deepEqual(allowance('start'), DAILY.start, wrong)
    }
  } finally {
    delete process.env.DEFENDABLE_DAILY_REFLECTIONS
  }
})
