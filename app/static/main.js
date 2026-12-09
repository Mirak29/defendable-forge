// The explain-back panel: intro, hands-free spoken conversation, private
// summary. Hands-free: the question is read aloud, then the panel listens;
// a few seconds of silence after the answer sends it.
import { invoke, view } from '@forge/bridge'
import { canListen, listen, speak, stopSpeaking } from './voice.js'
import { endOfAnswer } from './turn-taking.js'

const STATUS_LABEL = {
  en: { clear: 'Clear', recheck: 'Worth a second look', not_discussed: 'Not discussed' },
  fr: { clear: 'Clair', recheck: 'À revoir', not_discussed: 'Non abordé' },
}

const state = {
  session: null,
  busy: '',
  error: '',
  draft: '',
  lang: 'en',
  // 'idle' | 'speaking' | 'listening' | 'paused'
  voice: 'idle',
  spokenTurns: 0,
}
const app = document.getElementById('app')

let listener = null
let lastSpeechAt = 0
let silenceTimer = null

const escape = (text) =>
  String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

function set(patch) {
  Object.assign(state, patch)
  render()
}

/* ---------- voice loop ---------- */

function stopListening() {
  listener?.stop()
  listener = null
  clearInterval(silenceTimer)
  silenceTimer = null
}

function startListening() {
  if (!canListen || state.session?.status !== 'asking') return
  stopSpeaking()
  stopListening()
  lastSpeechAt = Date.now()
  listener = listen(
    state.session.lang,
    (text) => {
      state.draft = text
      lastSpeechAt = Date.now()
      const box = document.getElementById('draft')
      if (box) box.value = text
    },
    (error) => {
      stopListening()
      set({ voice: 'paused', error: `Microphone: ${error}. You can type your answer instead.` })
    },
  )
  // Checks the silence a few times a second; sends when the answer is over.
  silenceTimer = setInterval(() => {
    if (endOfAnswer({ text: state.draft, lastSpeechAt, now: Date.now() })) send()
  }, 250)
  set({ voice: 'listening' })
}

// Reads the interviewer's turn aloud, then listens for the answer.
async function sayThenListen(text) {
  stopListening()
  set({ voice: 'speaking' })
  await speak(text, state.session.lang)
  if (state.voice !== 'speaking') return // paused or answered meanwhile
  if (state.session?.status === 'asking') startListening()
  else set({ voice: 'idle' })
}

/* ---------- server calls ---------- */

async function call(name, payload, busy) {
  stopListening()
  set({ busy, error: '' })
  try {
    const result = await invoke(name, payload)
    if (result?.error) return set({ busy: '', error: result.error, voice: 'paused' })
    set({ busy: '', session: result.session, draft: '' })
    afterUpdate()
  } catch (error) {
    set({ busy: '', error: String(error?.message ?? error), voice: 'paused' })
  }
}

// Speaks each new interviewer turn once, and asks for the summary when due.
function afterUpdate() {
  const s = state.session
  if (!s) return
  if (s.turns.length > state.spokenTurns) {
    state.spokenTurns = s.turns.length
    const last = s.turns.at(-1)
    if (last.role === 'ai') sayThenListen(last.text)
  }
  if (s.status === 'summarizing' && !state.busy) call('session:summarize', {}, 'summary')
}

function send() {
  if (!state.draft.trim() || state.busy) return
  call('session:answer', { text: state.draft, turns: state.session.turns.length }, 'answer')
}

const actions = {
  start: () => call('session:start', { lang: state.lang }, 'plan'),
  send,
  pause: () => {
    stopListening()
    stopSpeaking()
    set({ voice: 'paused' })
  },
  resume: () => startListening(),
  repeat: () => sayThenListen(state.session.turns.at(-1).text),
  restart: () => {
    state.spokenTurns = 0
    call('session:reset', {}, 'reset')
  },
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
    </div>`
}

const VOICE_TEXT = {
  speaking: 'Speaking…',
  listening: 'Listening — pause for a moment when you are done',
  paused: 'Paused',
  idle: '',
}

function conversationView(s) {
  const last = s.turns.at(-1)
  const history = s.turns
    .slice(0, -1)
    .map((t) => `<p class="turn"><strong>${t.role === 'ai' ? 'Defendable' : 'You'}:</strong> ${escape(t.text)}</p>`)
    .join('')
  const listening = state.voice === 'listening'
  const control =
    state.voice === 'paused' || !canListen
      ? canListen
        ? '<button data-action="resume">Resume listening</button>'
        : ''
      : '<button data-action="pause">Pause</button>'
  return `
    <div class="progress">Question ${s.asked} of ${s.total}</div>
    <div class="question">${escape(last.text)}</div>
    <p class="row muted">${listening ? '<span class="dot"></span>' : ''}${VOICE_TEXT[state.voice] ?? ''}</p>
    <textarea id="draft" aria-label="Your answer" placeholder="${canListen ? 'Your words appear here; you can also type' : 'Type your answer'}">${escape(state.draft)}</textarea>
    <div class="row">
      <button class="primary" data-action="send" ${state.busy ? 'disabled' : ''}>Send now</button>
      ${control}
      <button data-action="repeat">Repeat the question</button>
    </div>
    ${history ? `<details><summary class="muted">Conversation so far</summary>${history}</details>` : ''}`
}

function summaryView(s) {
  const labels = STATUS_LABEL[s.lang] ?? STATUS_LABEL.en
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

const BUSY_TEXT = {
  plan: 'Reading your pull request and preparing a few questions…',
  answer: 'Thinking…',
  summary: 'Writing your private summary…',
  reset: 'Starting over…',
  load: 'Loading…',
}

function render() {
  const s = state.session
  let body
  if (!s) body = introView()
  else if (s.status === 'done') body = summaryView(s)
  else if (s.status === 'summarizing') body = `<div class="question">${escape(s.turns.at(-1).text)}</div>`
  else body = conversationView(s)
  const busy = state.busy ? `<p class="row muted"><span class="spinner"></span>${BUSY_TEXT[state.busy]}</p>` : ''
  const error = state.error ? `<p class="error" role="alert">${escape(state.error)}</p>` : ''
  app.innerHTML = `${body}${busy}${error}`
}

app.addEventListener('click', (event) => {
  const action = event.target.closest('[data-action]')?.dataset.action
  if (action && !state.busy) actions[action]()
})
app.addEventListener('input', (event) => {
  if (event.target.id === 'draft') {
    // Typing takes over from the microphone: no automatic sending.
    state.draft = event.target.value
    if (listener) {
      stopListening()
      state.voice = 'paused'
    }
  }
  if (event.target.id === 'lang') state.lang = event.target.value
})
app.addEventListener('change', (event) => {
  if (event.target.id === 'lang') state.lang = event.target.value
})

async function boot() {
  await view.theme.enable().catch(() => {})
  set({ busy: 'load' })
  const result = await invoke('session:get').catch((e) => ({ error: String(e) }))
  if (result?.error) return set({ busy: '', error: result.error })
  // A session already under way is shown paused: the browser needs a click
  // before it may speak or listen again.
  state.spokenTurns = result.session?.turns.length ?? 0
  set({ busy: '', session: result.session, voice: result.session ? 'paused' : 'idle' })
  afterUpdate()
}

boot()
