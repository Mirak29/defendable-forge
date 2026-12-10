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
  assert.equal(w.said.at(-1), 'Got it. And twice?')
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
  assert.deepEqual(payloads, [{ shared: true }])
  assert.equal(interview.state.session?.shared, true)
  assert.equal(interview.state.busy, '')
  interview.dispose()
})
