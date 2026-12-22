import assert from 'node:assert/strict'
import { test } from 'node:test'
import './fake-speech'

class Recognizer {
  static instances: Recognizer[] = []
  start() { Recognizer.instances.push(this) }
  stop() {}
  continuous = false
  onerror?: (event: { error: string }) => void
  onresult?: (event: unknown) => void
  onend?: () => void
}

Object.assign(window, { SpeechRecognition: Recognizer, SpeechRecognitionPhrase: class {} })
Object.assign(globalThis, { SpeechSynthesisUtterance: class {} })

test('a browser abort requires a deliberate retry, without reopening the microphone', async () => {
  const { listen } = await import('../static/voice')
  const errors: string[] = []
  const listener = listen(() => assert.fail(), error => errors.push(error))
  const first = Recognizer.instances[0]!
  first.onerror!({ error: 'aborted' })
  first.onend!()
  listener.stop()
  assert.deepEqual(errors, ['aborted'])
  assert.equal(Recognizer.instances.length, 1)
})

test('cancel settles speech even if the engine never emits an end event', async () => {
  const { speak, stopSpeaking } = await import('../static/voice')
  const reading = speak('This is a question.').then(() => true)
  stopSpeaking()
  assert.equal(await Promise.race([reading, new Promise(resolve => setImmediate(() => resolve(false)))]), true)
})

test('interim speech is replaced, phrases accumulate, and network errors end the current run', async () => {
  const { listen } = await import('../static/voice')
  const heard: string[] = []
  const errors: string[] = []
  const listener = listen(text => heard.push(text), e => errors.push(e))
  const first = Recognizer.instances.at(-1)!
  const phrase = (transcript: string, isFinal = true) => ({ resultIndex: 0, results: [{isFinal,0:{transcript}}] })
  first.onresult!(phrase('A web', false))
  first.onresult!(phrase('A webhook'))
  first.onend!()
  const second = Recognizer.instances.at(-1)!
  first.onresult!(phrase('late'))
  second.onresult!(phrase('times out'))
  second.onerror!({error:'network'})
  second.onend!()
  listener.stop()
  assert.deepEqual(errors, ['network'])
  assert.deepEqual(heard, ['A web','A webhook','A webhook times out'])
  assert.equal(Recognizer.instances.at(-1),second)
})

// Recorded from Chrome 159: after a pause it can end the session without ever
// settling the phrase it was showing.
test('words still being heard are kept when the browser ends without settling them', async () => {
  const { listen } = await import('../static/voice')
  const heard: string[] = []
  const listener = listen(text => heard.push(text), () => assert.fail())
  const words = (...parts: [string, boolean][]) => ({ results: parts.map(([transcript, isFinal]) => ({ isFinal, 0: { transcript } })) })
  const first = Recognizer.instances.at(-1)!
  first.onresult!(words(['the webhook retries', false]))
  first.onend!()
  const second = Recognizer.instances.at(-1)!
  assert.notEqual(second, first)
  second.onresult!(words(['because the provider', true], [' has a', false], [' deadline', false]))
  listener.stop()
  assert.equal(heard.at(-1), 'the webhook retries because the provider has a deadline')
})

test('one session listens through the pauses of an answer', async () => {
  const { listen } = await import('../static/voice')
  listen(() => {}, () => {}).stop()
  assert.equal(Recognizer.instances.at(-1)!.continuous, true)
})

const settle = () => new Promise(resolve => setImmediate(resolve))

test('the voice takes a breath between sentences, and a failed one does not cut off the rest', async t => {
  const sentences: SpeechSynthesisUtterance[] = []
  t.mock.method(speechSynthesis, 'speak', (u: SpeechSynthesisUtterance) => sentences.push(u))
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const { speak, SENTENCE_PAUSE_MS } = await import('../static/voice')
  let finished = false
  const speaking = speak('Got it. Why retry?').then(() => { finished = true })
  sentences[0]!.onerror!({error:'synthesis-failed'} as SpeechSynthesisErrorEvent)
  await settle()
  t.mock.timers.tick(SENTENCE_PAUSE_MS - 1)
  await settle()
  assert.equal(sentences.length, 1)
  t.mock.timers.tick(1)
  await settle()
  assert.equal(sentences.length, 2)
  assert.equal(finished, false)
  sentences[1]!.onend!({} as SpeechSynthesisEvent)
  await speaking
  assert.equal(finished, true)
})

test('stopping during the breath says nothing more', async t => {
  const sentences: SpeechSynthesisUtterance[] = []
  t.mock.method(speechSynthesis, 'speak', (u: SpeechSynthesisUtterance) => sentences.push(u))
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval'] })
  const { speak, stopSpeaking } = await import('../static/voice')
  const speaking = speak('Got it. Why retry?')
  sentences[0]!.onend!({} as SpeechSynthesisEvent)
  await settle()
  stopSpeaking()
  await speaking
  t.mock.timers.tick(5000)
  await settle()
  assert.equal(sentences.length, 1)
})

test('a long spoken question keeps moving and cancellation stops all further nudges', async t => {
  const { speak, stopSpeaking } = await import('../static/voice')
  t.mock.timers.enable({apis:['setInterval']})
  let nudges = 0
  Object.assign(speechSynthesis, {speaking:false, pause() {}, resume() {nudges++}})
  const pending = speak('What happens after a timeout?')
  t.mock.timers.tick(10000)
  assert.equal(nudges,0)
  Object.assign(speechSynthesis,{speaking:true})
  t.mock.timers.tick(10000)
  assert.equal(nudges,1)
  stopSpeaking()
  await pending
  t.mock.timers.tick(20000)
  assert.equal(nudges,1)
})

test('silent and interrupted prompts settle without waiting for more sentences', async t => {
  const { speak } = await import('../static/voice')
  const engine = globalThis.speechSynthesis
  const sentences: SpeechSynthesisUtterance[] = []
  t.mock.method(engine, 'speak', (u: SpeechSynthesisUtterance) => sentences.push(u))
  try {
    Object.assign(globalThis, { speechSynthesis: undefined })
    await speak('No speech engine')
  } finally { Object.assign(globalThis, { speechSynthesis: engine }) }
  await speak('')
  assert.equal(sentences.length, 0)
  const pending = speak('First sentence. Second sentence.')
  sentences[0]!.onerror!({error:'interrupted'} as SpeechSynthesisErrorEvent)
  await pending
})
