// The explain-back panel: intro, hands-free spoken conversation, private
// summary. Hands-free: the question is read aloud, then the panel listens;
// at each pause the model judges whether the answer is over.
import { invoke, view } from '@forge/bridge'
import { canListen, listen, speak, stopSpeaking, type Listener } from './voice'
import { pauseToCheck } from './turn-taking'
import { recordPcm24k } from './pcm'
import type { Lang, Reply, SessionView, Status } from '../src/types'

const STATUS_LABEL: Record<Lang, Record<Status, string>> = {
  en: { clear: 'Clear', recheck: 'Worth a second look', not_discussed: 'Not discussed' },
  fr: { clear: 'Clair', recheck: 'À revoir', not_discussed: 'Non abordé' },
}

type Busy = '' | 'plan' | 'answer' | 'summary' | 'reset' | 'load'
type VoiceState = 'idle' | 'speaking' | 'listening' | 'paused'

const state: {
  session: SessionView | null
  busy: Busy
  error: string
  draft: string
  lang: Lang
  voice: VoiceState
  spokenTurns: number
} = { session: null, busy: '', error: '', draft: '', lang: 'en', voice: 'idle', spokenTurns: 0 }

const app = document.getElementById('app') as HTMLElement
// Spike tools show in the development environment only.
let isDevelopment = false

let listener: Listener | null = null
let lastSpeechAt = 0
let silenceTimer: ReturnType<typeof setInterval> | undefined
// The model said "still thinking" at this time (null: it did not).
let waitingSince: number | null = null
// A pause is being judged by the model.
let judging: { text: string; askedAt: number } | null = null

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const escape = (text: unknown) => String(text ?? '').replace(/[&<>"']/g, (c) => ENTITIES[c] ?? c)
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

const ask = (name: string, payload?: Record<string, unknown>) =>
  (invoke(name, payload) as Promise<Reply>).catch((error: unknown): Reply => ({ error: messageOf(error) }))

function set(patch: Partial<typeof state>) {
  Object.assign(state, patch)
  render()
}

/* ---------- voice loop ---------- */

function stopListening() {
  listener?.stop()
  listener = null
  clearInterval(silenceTimer)
  silenceTimer = undefined
  waitingSince = null
  judging = null
}

function startListening() {
  const session = state.session
  if (!canListen || session?.status !== 'asking') return
  stopSpeaking()
  stopListening()
  lastSpeechAt = Date.now()
  listener = listen(
    session.lang,
    (text) => {
      state.draft = text
      lastSpeechAt = Date.now()
      waitingSince = null // they went on: the earlier "still thinking" is over
      const box = document.getElementById('draft') as HTMLTextAreaElement | null
      if (box) box.value = text
    },
    (error) => {
      stopListening()
      set({ voice: 'paused', error: `Microphone: ${error}. You can type your answer instead.` })
    },
  )
  // A few times a second: is this pause worth asking the model about?
  silenceTimer = setInterval(() => {
    if (judging || state.busy) return
    const verdict = pauseToCheck({ text: state.draft, lastSpeechAt, now: Date.now(), waitingSince })
    if (verdict) void judge(verdict === 'final')
  }, 250)
  set({ voice: 'listening' })
}

// Asks the model whether the answer is over, while still listening.
async function judge(final: boolean) {
  const session = state.session
  if (!session) return
  const text = state.draft
  const asked = { text, askedAt: Date.now() }
  judging = asked
  const result = await ask('session:think', { text, turns: session.turns.length, final })
  const spokeMeanwhile = lastSpeechAt > asked.askedAt || state.draft !== text
  judging = null
  if (result.error) return set({ error: result.error })
  if (result.wait) {
    waitingSince ??= Date.now()
    return
  }
  // They took up the thread while the model was thinking: the answer goes on.
  if (spokeMeanwhile || !listener) return
  if (result.ready) void call('session:commit', { text }, 'answer')
  else if (result.session !== undefined) set({ session: result.session })
}

// Reads the interviewer's turn aloud, then listens for the answer.
async function sayThenListen(text: string) {
  const session = state.session
  if (!session) return
  stopListening()
  set({ voice: 'speaking' })
  await speak(text, session.lang)
  if (state.voice !== 'speaking') return // paused or answered meanwhile
  if (state.session?.status === 'asking') startListening()
  else set({ voice: 'idle' })
}

/* ---------- server calls ---------- */

async function call(name: string, payload: Record<string, unknown>, busy: Busy) {
  stopListening()
  set({ busy, error: '' })
  const result = await ask(name, payload)
  if (result.error) return set({ busy: '', error: result.error, voice: 'paused' })
  set({ busy: '', session: result.session ?? null, draft: '' })
  afterUpdate()
}

// Speaks each new interviewer turn once, and asks for the summary when due.
function afterUpdate() {
  const s = state.session
  if (!s) return
  if (s.turns.length > state.spokenTurns) {
    state.spokenTurns = s.turns.length
    const last = s.turns.at(-1)
    if (last?.role === 'ai') void sayThenListen(last.text)
  }
  if (s.status === 'summarizing' && !state.busy) void call('session:summarize', {}, 'summary')
}

// "Send now" or a typed answer: final at once, no waiting.
async function send() {
  const text = state.draft.trim()
  const session = state.session
  if (!text || state.busy || !session) return
  stopListening()
  set({ busy: 'answer', error: '' })
  const result = await ask('session:think', { text, turns: session.turns.length, final: true })
  set({ busy: '' })
  if (result.error) return set({ error: result.error, voice: 'paused' })
  if (result.ready) void call('session:commit', { text }, 'answer')
}

const actions: Record<string, () => void> = {
  start: () => void call('session:start', { lang: state.lang }, 'plan'),
  send: () => void send(),
  pause: () => {
    stopListening()
    stopSpeaking()
    set({ voice: 'paused' })
  },
  resume: () => startListening(),
  repeat: () => {
    const last = state.session?.turns.at(-1)
    if (last) void sayThenListen(last.text)
  },
  'probe-en': () => void probe('en'),
  'probe-fr': () => void probe('fr'),
  restart: () => {
    state.spokenTurns = 0
    void call('session:reset', {}, 'reset')
  },
}

// Spike: 4 seconds of speech, transcribed by Meta through the server.
async function probe(lang: Lang) {
  set({ busy: 'answer', error: 'Recording 4 seconds: speak now…' })
  const audio = await recordPcm24k(4)
  const result = await ask('stt:probe', { audio, lang })
  set({ busy: '', error: result.error ?? 'no answer' })
}

/* ---------- views ---------- */

function introView() {
  return `
    <h2>Explain your pull request</h2>
    <p>Two minutes, out loud, before you merge. A short conversation about your own changes, then a private note on what to re-read.</p>
    <p class="muted">Only you see this conversation and its result. Your code stays in Atlassian; voice uses your browser's speech service, and you can type instead.</p>
    <div class="row">
      <label for="lang" class="muted">Language</label>
      <select id="lang">
        <option value="en" ${state.lang === 'en' ? 'selected' : ''}>English</option>
        <option value="fr" ${state.lang === 'fr' ? 'selected' : ''}>Français</option>
      </select>
      <button class="primary" data-action="start" ${state.busy ? 'disabled' : ''}>Start the conversation</button>
    </div>
    ${isDevelopment ? '<p class="row muted">Spike: <button data-action="probe-en">Meta transcription (EN, 4 s)</button><button data-action="probe-fr">Meta transcription (FR, 4 s)</button></p>' : ''}`
}

const VOICE_TEXT: Record<VoiceState, string> = {
  speaking: 'Speaking…',
  listening: 'Listening — pause for a moment when you are done',
  paused: 'Paused',
  idle: '',
}

function conversationView(s: SessionView) {
  const last = s.turns.at(-1)
  const history = s.turns
    .slice(0, -1)
    .map((t) => `<p class="turn"><strong>${t.role === 'ai' ? 'Defendable' : 'You'}:</strong> ${escape(t.text)}</p>`)
    .join('')
  const listening = state.voice === 'listening'
  const control = !canListen
    ? ''
    : state.voice === 'paused'
      ? '<button data-action="resume">Resume listening</button>'
      : '<button data-action="pause">Pause</button>'
  return `
    <div class="progress">Question ${s.asked} of ${s.total}</div>
    <div class="question">${escape(last?.text)}</div>
    <p class="row muted">${listening ? '<span class="dot"></span>' : ''}${VOICE_TEXT[state.voice]}</p>
    <textarea id="draft" aria-label="Your answer" placeholder="${canListen ? 'Your words appear here; you can also type' : 'Type your answer'}">${escape(state.draft)}</textarea>
    <div class="row">
      <button class="primary" data-action="send" ${state.busy ? 'disabled' : ''}>Send now</button>
      ${control}
      <button data-action="repeat">Repeat the question</button>
    </div>
    ${history ? `<details><summary class="muted">Conversation so far</summary>${history}</details>` : ''}`
}

function summaryView(s: SessionView) {
  if (!s.summary) return ''
  const labels = STATUS_LABEL[s.lang]
  const items = s.summary.items
    .map(
      (i) => `
      <div class="item">
        <div class="row"><span class="badge ${i.status}">${labels[i.status]}</span><strong>${escape(i.topic)}</strong></div>
        <div class="where">${escape(i.file)}${i.line ? `:${i.line}` : ''}</div>
        <p>${escape(i.note)}</p>
        ${i.quote ? `<blockquote>“${escape(i.quote)}”</blockquote>` : ''}
      </div>`,
    )
    .join('')
  return `
    <h2>Your private summary</h2>
    <p>${escape(s.summary.overall)}</p>
    ${items}
    <div class="row"><button data-action="restart">Start again</button></div>`
}

const BUSY_TEXT: Record<Exclude<Busy, ''>, string> = {
  plan: 'Reading your pull request and preparing a few questions…',
  answer: 'Thinking…',
  summary: 'Writing your private summary…',
  reset: 'Starting over…',
  load: 'Loading…',
}

function render() {
  const s = state.session
  let body: string
  if (!s) body = introView()
  else if (s.status === 'done') body = summaryView(s)
  else if (s.status === 'summarizing') body = `<div class="question">${escape(s.turns.at(-1)?.text)}</div>`
  else body = conversationView(s)
  const busy = state.busy ? `<p class="row muted"><span class="spinner"></span>${BUSY_TEXT[state.busy]}</p>` : ''
  const error = state.error ? `<p class="error" role="alert">${escape(state.error)}</p>` : ''
  app.innerHTML = `${body}${busy}${error}`
}

app.addEventListener('click', (event) => {
  const action = (event.target as HTMLElement).closest<HTMLElement>('[data-action]')?.dataset.action
  if (action && !state.busy) actions[action]?.()
})
app.addEventListener('input', (event) => {
  const target = event.target as HTMLInputElement
  if (target.id === 'draft') {
    // Typing takes over from the microphone: no automatic sending.
    state.draft = target.value
    if (listener) {
      stopListening()
      state.voice = 'paused'
    }
  }
})
app.addEventListener('change', (event) => {
  const target = event.target as HTMLSelectElement
  if (target.id === 'lang') state.lang = target.value === 'fr' ? 'fr' : 'en'
})

async function boot() {
  await view.theme.enable().catch(() => {})
  const ctx = (await view.getContext().catch(() => null)) as { environmentType?: string } | null
  isDevelopment = ctx?.environmentType === 'DEVELOPMENT'
  set({ busy: 'load' })
  const result = await ask('session:get')
  if (result.error) return set({ busy: '', error: result.error })
  const session = result.session ?? null
  // A session already under way is shown paused: the browser needs a click
  // before it may speak or listen again.
  state.spokenTurns = session?.turns.length ?? 0
  set({ busy: '', session, voice: session ? 'paused' : 'idle' })
  afterUpdate()
}

void boot()
