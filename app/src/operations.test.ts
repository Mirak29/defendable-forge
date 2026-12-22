// Each paid operation runs once, a second tab waits for it instead of paying
// again, and a reflection always ends in a readable result. Runs the real
// resolvers and client against the in-memory fixture.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Interview } from '../static/interview'
import { handlers, db, results, modelCalls, beforeModel, setHead, setAddedLines } from '../dev/fixture'
import { DAILY } from './quota'
import type { Session } from './types'

const key = (id = 7) => `session:author:repo:${id}`
const context = (id = 7) => ({ accountId: 'author', workspaceId: 'ws', extension: { repository: { uuid: 'repo' }, pullRequest: { id } } })
const tick = () => new Promise(resolve => setImmediate(resolve))

function client(id = 7) {
  return new Interview({
    ask: (name, payload) => handlers.get(name)!({ context: context(id), payload }),
    drafts: new Map(),
    canListen: false,
    speak: async () => {},
    askForMicrophone: async () => null,
    stopSpeaking: () => {},
    listen: () => assert.fail('unexpected listening'),
  })
}

function fresh() {
  db.clear()
  modelCalls.length = 0
  beforeModel.clear()
}

function signal() {
  let resolve = () => {}
  const promise = new Promise<void>(done => (resolve = done))
  return { promise, resolve }
}

/** Holds the next call of this model tool open until released. */
function hold(tool: string) {
  const entered = signal()
  const release = signal()
  beforeModel.set(tool, async () => {
    beforeModel.delete(tool)
    entered.resolve()
    await release.promise
  })
  return { entered: entered.promise, release: () => release.resolve() }
}

const failing = (tool: string) => beforeModel.set(tool, async () => { throw new Error('model unavailable') })

async function answered(panel: Interview, text = 'It retries until the provider deadline') {
  await panel.start(true)
  panel.type(text)
  await panel.send()
  await tick()
}

const summarize = (panel: Interview, id = 7) => handlers.get('session:summarize')!({
  context: context(id), payload: { id: panel.state.session?.id, turns: panel.state.session?.turns.length },
})

test('an unavailable model ends in a private result with the author’s answers after two attempts', async () => {
  fresh()
  const panel = client()
  await answered(panel)
  failing('write_summary')
  await panel.action('finish')
  await tick()
  assert.equal(panel.state.failure?.code, 'unexpected')
  panel.state.failure?.retry()
  await tick(); await tick()
  assert.equal(panel.state.failure?.code, 'unexpected')
  beforeModel.clear()
  panel.state.failure?.retry()
  await tick(); await tick()
  assert.equal(panel.state.failure, null)
  assert.deepEqual(modelCalls.filter(c => c === 'write_summary'), ['write_summary', 'write_summary'])
  const shown = panel.state.session
  assert.equal(shown?.status, 'done')
  assert.equal(shown?.summary?.unassessed, true)
  assert.match(shown?.summary?.items[0]?.quote ?? '', /provider deadline/)
  assert.equal(shown?.badge, null)
  assert.deepEqual(shown?.signals, [])
  const reloaded = client()
  await reloaded.load()
  assert.equal(reloaded.state.session?.summary?.unassessed, true)
  assert.equal(modelCalls.filter(c => c === 'write_summary').length, 2)
  const refused = await handlers.get('session:share')!({ context: context(), payload: { id: shown?.id, turns: shown?.turns.length, summaryRevision: shown?.summaryRevision, shared: true, preview: 'x' } })
  assert.equal(refused.problem, 'outdated')
})

test('answer allowances never pay for the summary, and the summary has its own two attempts', async () => {
  fresh()
  const panel = client()
  await answered(panel)
  failing('write_summary')
  await panel.action('finish')
  for (let i = 0; i < 5; i++) { panel.state.failure?.retry(); await tick(); await tick() }
  assert.equal(modelCalls.filter(c => c === 'write_summary').length, 2)
  assert.equal(panel.state.session?.status, 'done')
})

test('a second tab waits for a summary being written instead of paying again', async () => {
  fresh()
  const a = client()
  await answered(a)
  const held = hold('write_summary')
  const finishing = a.action('finish')
  await held.entered
  const b = client()
  await b.load()
  await tick()
  assert.equal(b.state.busy, 'summary')
  assert.deepEqual(await summarize(b), { working: true })
  held.release()
  await finishing
  await tick()
  assert.equal(a.state.session?.status, 'done')
  await b.load()
  assert.equal(b.state.session?.status, 'done')
  assert.equal(modelCalls.filter(c => c === 'write_summary').length, 1)
})

test('a late summary from an expired attempt never replaces the newer one', async t => {
  fresh()
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 17, 10) })
  const a = client()
  await answered(a)
  const held = hold('write_summary')
  void a.action('finish')
  await held.entered
  t.mock.timers.tick(5 * 60_000)
  const b = client()
  await b.load()
  await tick(); await tick()
  assert.equal(b.state.session?.status, 'done')
  const winner = (db.get(key()) as Session).revision
  held.release()
  await tick(); await tick()
  assert.equal((db.get(key()) as Session).revision, winner)
  assert.equal(modelCalls.filter(c => c === 'write_summary').length, 2)
})

test('a reset while the summary is written is never undone by the late result', async () => {
  fresh()
  const a = client()
  await answered(a)
  const held = hold('write_summary')
  void a.action('finish')
  await held.entered
  const b = client()
  await b.load()
  await b.startOver()
  held.release()
  await tick(); await tick()
  assert.equal(db.get(key()), undefined)
})

/** Daily start counters: [installation, this account]. */
const starts = () => {
  const keys = [...db.keys()].filter(k => k.startsWith('quota:') && k.includes(':start'))
  const value = (account: boolean) => Number(db.get(keys.find(k => k.endsWith(':author') === account) ?? '') ?? 0)
  return [value(false), value(true)]
}

test('starting again while a reflection exists returns it without charging or planning', async () => {
  fresh()
  const a = client()
  const b = client()
  await b.load()
  await a.start(true)
  assert.deepEqual(starts(), [1, 1])
  modelCalls.length = 0
  await b.start(true)
  assert.equal(b.state.failure, null)
  assert.equal(b.state.session?.id, a.state.session?.id)
  await a.start(true)
  assert.equal(a.state.session?.id, b.state.session?.id)
  assert.deepEqual(modelCalls, [])
  assert.deepEqual(starts(), [1, 1])
})

test('a reflection returned for a pushed change keeps its outdated state', async () => {
  fresh()
  const a = client()
  await a.start(true)
  setHead('fedcba98')
  try {
    const again = await handlers.get('session:start')!({ context: context(), payload: { typed: true } })
    assert.equal(again.session?.outdated, true)
    assert.equal(again.session?.location, undefined)
    assert.deepEqual(starts(), [1, 1])
  } finally {
    setHead('abcdef01')
  }
})

// What the model sent for a one-line change in Bitbucket (12-22): a word in
// place of the opener, and empty lists.
const NO_QUESTION = { opener: 'opener', around: [], choice: [], what_if: [] }

async function startedWithout(questions: unknown, lines: number) {
  fresh()
  const usual = results.plan_questions
  results.plan_questions = questions
  setAddedLines(lines)
  try {
    const panel = client()
    await panel.start(true)
    return panel.state
  } finally {
    results.plan_questions = usual
    setAddedLines(31)
  }
}

test('a one-line change is asked its single question directly', async () => {
  const { session, failure } = await startedWithout(NO_QUESTION, 1)
  assert.equal(failure, null)
  assert.deepEqual([session?.total, session?.turns[0]?.text], [1, 'Question 1?'])
  assert.deepEqual(modelCalls, ['ask_question'])
})

test('a plan without any question falls back to a single one', async () => {
  const { session, failure } = await startedWithout(NO_QUESTION, 31)
  assert.equal(failure, null)
  assert.deepEqual([session?.total, session?.turns[0]?.text], [1, 'Question 1?'])
  assert.deepEqual(modelCalls, ['plan_questions', 'ask_question'])
  assert.deepEqual(starts(), [1, 1])
})

test('two first starts at once plan once, charge once, and both tabs get the reflection', async () => {
  fresh()
  const held = hold('plan_questions')
  const a = client()
  const starting = a.start(true)
  await held.entered
  const b = client()
  assert.deepEqual(await handlers.get('session:start')!({ context: context(), payload: { typed: true } }), { working: true })
  held.release()
  await starting
  await b.load()
  assert.equal(b.state.session?.id, a.state.session?.id)
  assert.deepEqual(modelCalls, ['plan_questions'])
  assert.deepEqual(starts(), [1, 1])
})

test('duplicate start requests never use up a legitimate reflection', async () => {
  fresh()
  for (let id = 1; id <= DAILY.start.account; id++) {
    const panel = client(id)
    await panel.start(true)
    await panel.start(true)
    await client(id).start(true)
    assert.equal(panel.state.failure, null, 'reflection ' + id)
  }
  assert.deepEqual(starts(), [DAILY.start.account, DAILY.start.account])
})

/** A panel with a simulated microphone: say() is what speech recognition hears. */
function voice(id = 7) {
  let heard: (text: string) => void = () => assert.fail('not listening')
  const panel = new Interview({
    ask: (name, payload) => handlers.get(name)!({ context: context(id), payload }),
    drafts: new Map(),
    canListen: true,
    speak: async () => {},
    askForMicrophone: async () => null,
    stopSpeaking: () => {},
    listen: (onText) => { heard = onText; return { stop() {} } },
  })
  return { panel, say: (text: string) => heard(text) }
}

const devTurns = () => (db.get(key()) as Session).turns.filter(t => t.role === 'dev')

test('Continue during an automatic check pays for one judgement, not two', async t => {
  fresh()
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: Date.UTC(2026, 11, 17, 10) })
  const { panel, say } = voice()
  await panel.start(false)
  await tick()
  modelCalls.length = 0
  const held = hold('next_move')
  say('It retries')
  t.mock.timers.tick(8300)
  await held.entered
  const click = panel.send()
  await tick()
  held.release()
  await click
  await tick()
  assert.deepEqual(modelCalls, ['next_move'])
  assert.equal((db.get(key()) as Session).calls, 1)
  assert.equal(panel.state.session?.asked, 2)
  assert.equal(devTurns().length, 1)
  panel.dispose()
})

test('words added while a check runs are the answer Continue sends', async t => {
  fresh()
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: Date.UTC(2026, 11, 17, 10) })
  const { panel, say } = voice()
  await panel.start(false)
  await tick()
  const held = hold('next_move')
  say('It retries on timeout')
  t.mock.timers.tick(1500)
  await held.entered
  say('It retries on timeout and backs off')
  const click = panel.send()
  await tick()
  held.release()
  await click
  await tick()
  assert.equal(devTurns()[0]?.text, 'It retries on timeout and backs off')
  assert.equal(panel.state.session?.asked, 2)
  panel.dispose()
})

test('past the allowance a short spoken answer waits for Continue, advances once, and never reaches team trends', async t => {
  fresh()
  t.mock.timers.enable({ apis: ['Date', 'setInterval'], now: Date.UTC(2026, 11, 17, 10) })
  const { panel, say } = voice()
  await panel.start(false)
  await tick()
  const row = db.get(key()) as Session
  row.calls = row.budget
  modelCalls.length = 0
  say('It retries')
  t.mock.timers.tick(10_000)
  await tick(); await tick()
  t.mock.timers.tick(10_000)
  await tick()
  assert.equal(panel.state.session?.asked, 1)
  assert.equal(panel.state.manual, true)

  const reopened = voice()
  await reopened.panel.load()
  reopened.panel.resume()
  reopened.say('It retries')
  t.mock.timers.tick(10_000)
  await tick(); await tick()
  assert.equal(reopened.panel.state.session?.asked, 1)
  reopened.panel.dispose()

  const cursor = { id: panel.state.session?.id, turns: panel.state.session?.turns.length }
  await panel.send()
  await tick()
  assert.equal(panel.state.session?.asked, 2)
  const again = await handlers.get('session:think')!({ context: context(), payload: { ...cursor, text: 'It retries', final: true, explicit: true } })
  assert.equal(again.problem, 'conflict')
  assert.deepEqual(modelCalls, [])
  await panel.action('finish')
  await tick(); await tick()
  assert.equal(panel.state.session?.status, 'done')
  assert.equal(panel.state.session?.summary?.items[0]?.status, 'recheck')
  assert.deepEqual(panel.state.session?.signals?.filter(s => s.concept === 'timeouts'), [])
  panel.dispose()
})

test('a second tab keeps waiting through a slow start and then joins the reflection', async t => {
  fresh()
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const held = hold('plan_questions')
  const a = client()
  const starting = a.start(true)
  await held.entered
  const b = client()
  const joining = b.start(true)
  for (let i = 0; i < 3; i++) {
    await tick(); await tick()
    t.mock.timers.tick(3000)
  }
  await tick()
  assert.equal(b.state.busy, 'plan')
  assert.equal(b.getState().session, null)
  held.release()
  await starting
  t.mock.timers.tick(3000)
  await joining
  assert.equal(b.state.busy, '')
  assert.equal(b.state.session?.id, a.state.session?.id)
  assert.deepEqual(modelCalls, ['plan_questions'])
  assert.deepEqual(starts(), [1, 1])
})
