import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Interview, type Deps } from '../static/interview'
import type { Reply, SessionView } from './types'

type Turns = SessionView['turns']

const session = (turns: Turns, status: SessionView['status'] = 'asking'): SessionView => ({
  id: 's1',
  status,
  turns,
  asked: 1,
  total: 4,
  summary: null,
  vocabulary: [],
  prUrl: null,
  shared: false,
  badge: null,
})

const first: Turns = [{ role: 'ai', lead: 'Hello.', text: 'Why retry?' }]
const second: Turns = [...first, { role: 'dev', text: 'Because' }, { role: 'ai', lead: 'Got it.', text: 'And twice?' }]

// A fake Forge and browser: answers are queued per resolver, speech ends at
// once, and say() is the person talking into the microphone.
function world(replies: Record<string, Reply[]>) {
  const asked: string[] = []
  const said: string[] = []
  let hear: ((text: string) => void) | null = null
  const deps: Deps = {
    ask: async (name) => {
      asked.push(name)
      return replies[name]?.shift() ?? {}
    },
    canListen: true,
    listen: (onText) => {
      hear = onText
      return { stop: () => (hear = null) }
    },
    speak: async (text) => void said.push(text),
    stopSpeaking: () => {},
    askForMicrophone: async () => null,
  }
  return { deps, asked, said, say: (text: string) => hear?.(text) }
}

// Lets the promises started in the background (speech, then listening) run.
const settle = () => new Promise((resolve) => setImmediate(resolve))

test('the first question is read aloud with its welcome, then the panel listens', async () => {
  const w = world({ 'session:start': [{ session: session(first) }] })
  const interview = new Interview(w.deps)
  await interview.start()
  await settle()
  assert.deepEqual(w.said, ['Hello. Why retry?'])
  assert.equal(interview.state.voice, 'listening')
  interview.dispose()
})

test('a conversation under way comes back paused, without reading the question again', async () => {
  const w = world({ 'session:get': [{ session: session(first) }] })
  const interview = new Interview(w.deps)
  await interview.load()
  await settle()
  assert.deepEqual(w.said, [])
  assert.equal(interview.state.voice, 'paused')
})

test('taking up the voice again keeps what was already typed', async () => {
  const w = world({ 'session:get': [{ session: session(first) }] })
  const interview = new Interview(w.deps)
  await interview.load()
  interview.type('It retries')
  interview.resume()
  w.say('five times')
  assert.equal(interview.state.draft, 'It retries five times')
  interview.dispose()
})

test('repeat reads the question again without its welcome', async () => {
  const w = world({ 'session:start': [{ session: session(first) }] })
  const interview = new Interview(w.deps)
  await interview.start()
  await settle()
  interview.repeat()
  await settle()
  assert.deepEqual(w.said, ['Hello. Why retry?', 'Why retry?'])
  interview.dispose()
})

test('a sent answer moves on to the next question, read aloud', async () => {
  const w = world({
    'session:start': [{ session: session(first) }],
    'session:think': [{ ready: true }],
    'session:commit': [{ session: session(second) }],
  })
  const interview = new Interview(w.deps)
  await interview.start()
  await settle()
  interview.type('Because')
  await interview.send()
  await settle()
  assert.deepEqual(w.asked, ['session:start', 'session:think', 'session:commit'])
  assert.equal(interview.state.draft, '')
  assert.equal(w.said.at(-1), 'Got it. And twice?')
  assert.equal(interview.state.voice, 'listening')
  interview.dispose()
})

test('an answer that went on while it was being sent keeps being heard', async () => {
  const w = world({
    'session:start': [{ session: session(first) }],
    'session:think': [{ ready: true }],
    'session:commit': [{ stale: true }],
  })
  const interview = new Interview(w.deps)
  await interview.start()
  await settle()
  interview.type('Because')
  await interview.send()
  assert.equal(interview.state.draft, 'Because')
  assert.equal(interview.state.voice, 'listening')
  assert.equal(interview.state.busy, '')
  interview.dispose()
})

test('a failed answer pauses the conversation and can be sent again', async () => {
  const w = world({
    'session:start': [{ session: session(first) }],
    'session:think': [{ problem: 'unexpected' }, { ready: true }],
    'session:commit': [{ session: session(second) }],
  })
  const interview = new Interview(w.deps)
  await interview.start()
  await settle()
  interview.type('Because')
  await interview.send()
  assert.equal(interview.state.failure?.code, 'unexpected')
  assert.equal(interview.state.voice, 'paused')
  assert.equal(interview.state.draft, 'Because')
  interview.state.failure?.retry?.()
  await settle()
  assert.equal(interview.state.failure, null)
  assert.equal(w.said.at(-1), 'Got it. And twice?')
  interview.dispose()
})

test('the summary is asked for once per conversation, and again only on try again', async () => {
  const writing = { session: session(second, 'summarizing') }
  const w = world({
    'session:get': [writing, writing],
    'session:summarize': [{ problem: 'unexpected' }, { session: session(second, 'done') }],
  })
  const interview = new Interview(w.deps)
  const summaries = () => w.asked.filter((name) => name === 'session:summarize').length
  await interview.load()
  await settle()
  assert.equal(summaries(), 1)
  assert.equal(interview.state.failure?.code, 'unexpected')
  const retry = interview.state.failure?.retry
  await interview.load() // the same conversation, still waiting for its summary
  await settle()
  assert.equal(summaries(), 1)
  retry?.()
  await settle()
  assert.equal(summaries(), 2)
  assert.equal(interview.state.session?.status, 'done')
})

test('a blocked microphone stops the listening, keeps its notice, and Resume tries again', async () => {
  const w = world({
    'session:start': [{ session: session(first) }],
    'session:think': [{ ready: true }],
    'session:commit': [{ session: session(second) }],
  })
  let listens = 0
  const listen = w.deps.listen
  w.deps.listen = (...args) => (listens++, listen(...args))
  w.deps.askForMicrophone = async () => 'not-allowed'
  const interview = new Interview(w.deps)
  await interview.start()
  await settle()
  assert.equal(listens, 0)
  assert.deepEqual([interview.state.voice, interview.state.mic], ['paused', 'not-allowed'])

  interview.type('Because')
  await interview.send()
  await settle()
  assert.deepEqual(w.said, [], 'typing fallback must stay quiet until the user requests voice')
  assert.equal(listens, 0)
  assert.deepEqual([interview.state.voice, interview.state.mic], ['paused', 'not-allowed'])

  interview.resume()
  assert.equal(listens, 1)
  assert.deepEqual([interview.state.voice, interview.state.mic], ['listening', null])
  interview.dispose()
})

test('a microphone refused while listening also stops the listening for the next questions', async () => {
  const w = world({
    'session:start': [{ session: session(first) }],
    'session:think': [{ ready: true }],
    'session:commit': [{ session: session(second) }],
  })
  let lose: (code: string) => void = () => {}
  let listens = 0
  w.deps.listen = (_onText, onError) => {
    listens++
    lose = onError
    return { stop: () => {} }
  }
  const interview = new Interview(w.deps)
  await interview.start()
  await settle()
  lose('not-allowed')
  interview.type('Because')
  await interview.send()
  await settle()
  assert.equal(listens, 1)
  assert.deepEqual([interview.state.voice, interview.state.mic], ['paused', 'not-allowed'])
  interview.dispose()
})

test('sharing the badge asks the server and shows what it answered', async () => {
  const summary = { overall: 'ok', items: [] }
  const finished = { ...session(first, 'done'), summary }
  const w = world({ 'session:get': [{ session: finished }], 'session:share': [{ session: { ...finished, shared: true } }] })
  const interview = new Interview(w.deps)
  await interview.load()
  const payloads: unknown[] = []
  const ask = w.deps.ask
  w.deps.ask = async (name, payload) => (payloads.push(payload), ask(name, payload))
  await interview.share(true)
  assert.deepEqual(payloads, [{ id: 's1', turns: 1, shared: true }])
  assert.equal(interview.state.session?.shared, true)
  assert.equal(interview.state.busy, '')
  interview.dispose()
})

test('typing mode never requests a microphone or speaks, including after resume', async () => {
  const typed = { ...session(first), typed: true }
  const w = world({
    'session:start': [{ session: typed }],
    'session:get': [{ session: typed }],
    'session:think': [{ ready: true }],
    'session:commit': [{ session: { ...session(second), typed: true } }],
  })
  w.deps.askForMicrophone = async () => assert.fail('microphone requested')
  const interview = new Interview(w.deps)
  await interview.start(true)
  await interview.load()
  interview.type('Hello')
  await interview.send()
  assert.deepEqual(w.said, [])
  assert.equal(interview.state.voice, 'idle')
  interview.dispose()
})

test('a late speech event cannot overwrite keyboard input', async () => {
  const w = world({ 'session:start': [{ session: session(first) }] })
  let late: (text: string) => void = () => {}
  w.deps.listen = onText => { late = onText; return { stop() {} } }
  const interview = new Interview(w.deps)
  await interview.start()
  await settle()
  interview.type('keep this')
  late('late event')
  assert.equal(interview.state.draft, 'keep this')
  interview.dispose()
})

test('reviewer refreshes never overlap, and one asked for meanwhile runs after, so the latest state wins', async () => {
  const w = world({})
  const panel = new Interview(w.deps)
  const pending: ((reply: Reply) => void)[] = []
  let open = 0
  let most = 0
  w.deps.ask = () => {
    most = Math.max(most, ++open)
    return new Promise(resolve => pending.push(reply => { open--; resolve(reply) }))
  }
  const calls = [panel.refreshReview(), panel.refreshReview(), panel.refreshReview()]
  assert.equal(pending.length, 1)
  pending[0]!({ review: { badge: { name: 'old', message: 'withdrawn' } } })
  await settle()
  assert.equal(pending.length, 2)
  pending[1]!({ review: { badge: null } })
  await Promise.all(calls)
  assert.equal(pending.length, 2)
  assert.equal(most, 1)
  assert.equal(panel.state.review?.badge, null)
})

test('speech service failure does not start another automatic listen on the next question', async () => {
  const w = world({
    'session:start': [{ session: session(first) }],
    'session:think': [{ ready: true }],
    'session:commit': [{ session: session(second) }],
  })
  let count = 0
  w.deps.listen = (_, fail) => {
    count++
    queueMicrotask(() => fail('network'))
    return { stop() {} }
  }
  const panel = new Interview(w.deps)
  await panel.start()
  await settle()
  panel.type('Written instead')
  await panel.send()
  await settle()
  assert.equal(count, 1)
  assert.equal(panel.state.mic, 'network')
  panel.dispose()
})

test('a service failure falls back to silent typing and ignores late transcripts until a deliberate retry', async () => {
  const w = world({
    'session:start': [{ session: session(first) }],
    'session:think': [{ ready: true }],
    'session:commit': [{ session: session(second) }],
  })
  let fail!: (code: string) => void
  let late!: (text: string) => void
  w.deps.listen = (text, error) => {
    fail = error
    late = text
    return { stop() {} }
  }
  const panel = new Interview(w.deps)
  try {
    await panel.start()
    await settle()
    late('Partial answer')
    fail('network')
    late('Unwanted')
    assert.equal(panel.state.draft, 'Partial answer')
    await panel.send()
    await settle()
    assert.equal(w.said.length, 1)
    assert.equal(panel.state.voice, 'paused')
    panel.resume()
    assert.equal(panel.state.voice, 'listening')
    assert.equal(panel.state.mic, null)
  } finally {
    panel.dispose()
  }
})


test('no response to microphone permission falls back to typing, even after a late grant',async t=>{
  t.mock.timers.enable({apis:['setTimeout']})
  const w = world({'session:start':[{session:session(first)}]})
  let permit!: (value:null)=>void
  w.deps.askForMicrophone = () => new Promise(resolve=>{permit=resolve})
  const panel = new Interview(w.deps)
  const started = panel.start()
  t.mock.timers.tick(8000)
  await settle()
  assert.equal(panel.state.busy,'')
  assert.equal(panel.state.blocked,true)
  assert.equal(panel.state.mic,'timeout')
  panel.type('Keep typing')
  permit(null)
  await started
  assert.deepEqual(w.said,[])
  assert.equal(panel.state.draft,'Keep typing')
  panel.dispose()
})

test('closing the panel before the plan arrives cannot start speech or listening',async()=>{
  const w = world({'session:start':[{session:session(first)}]})
  const panel = new Interview(w.deps)
  const opening = panel.start()
  panel.dispose()
  await opening
  await settle()
  panel.dispose()
  assert.deepEqual(w.said,[])
})

test('a pause followed by longer silence commits once and listens to the next topic', async t => {
  t.mock.timers.enable({apis: ['Date', 'setInterval'], now: 1000})
  const w = world({
    'session:start': [{ session: session(first) }],
    'session:think': [{ wait: true }, { ready: true }],
    'session:commit': [{ session: session(second) }],
  })
  const panel = new Interview(w.deps)
  try {
    await panel.start()
    await settle()
    t.mock.timers.tick(21000)
    assert.equal(panel.state.silent, true)
    w.say('It retries the delivery')
    t.mock.timers.tick(1500)
    await settle()
    assert.equal(w.asked.at(-1), 'session:think')
    assert.equal(panel.state.draft, 'It retries the delivery')
    t.mock.timers.tick(8000)
    await settle()
    assert.deepEqual(w.asked, ['session:start','session:think','session:think','session:commit'])
    assert.equal(panel.state.voice, 'listening')
    assert.equal(panel.state.draft, '')
  } finally { panel.dispose() }
})

test('skip preserves a draft and a failed skip can be retried once it is cleared', async () => {
  const w = world({
    'session:start': [{ session: session(first) }],
    'session:action': [{problem:'unavailable'}, {session:session(second, 'done')}],
  })
  const panel = new Interview(w.deps)
  try {
    await panel.start()
    await settle()
    panel.type('Unsent')
    await panel.action('skip')
    assert.equal(w.asked.length, 1)
    panel.type('')
    await panel.action('skip')
    assert.equal(panel.state.failure?.code, 'unavailable')
    panel.state.failure?.retry()
    await settle()
    assert.equal(panel.state.session?.status, 'done')
    assert.equal(panel.state.voice, 'idle')
  } finally { panel.dispose() }
})

test('speech resumed while thinking invalidates that result and a service error preserves the longer answer', async t => {
  t.mock.timers.enable({apis: ['Date', 'setInterval'], now: 1000})
  const w = world({
    'session:start': [{ session: session(first) }],
    'session:think': [{ ready: true }, { problem: 'unavailable' }],
  })
  const panel = new Interview(w.deps)
  try {
    await panel.start()
    await settle()
    w.say('It retries the delivery')
    t.mock.timers.tick(1500)
    w.say('It retries the delivery twice')
    await settle()
    assert.equal(w.asked.includes('session:commit'), false)
    t.mock.timers.tick(1500)
    await settle()
    assert.equal(panel.state.failure?.code, 'unavailable')
    assert.equal(panel.state.draft, 'It retries the delivery twice')
  } finally { panel.dispose() }
})

test('the spoken workflow can adopt an already advanced session without a second commit', async t => {
  t.mock.timers.enable({apis: ['Date','setInterval'], now: 1000})
  const w = world({
    'session:start': [{session:session(first)}],
    'session:think': [{session:session(second)}],
  })
  const panel = new Interview(w.deps)
  try {
    await panel.start()
    await settle()
    w.say('Retry the delivery once')
    t.mock.timers.tick(1500)
    await settle()
    assert.equal(panel.state.session?.turns.at(-1)?.text, 'And twice?')
    assert.equal(w.asked.includes('session:commit'), false)
  } finally { panel.dispose() }
})
