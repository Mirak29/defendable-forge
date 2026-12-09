// The explain-back panel: intro, spoken conversation, private summary.
import { invoke, view } from '@forge/bridge'
import { canListen, listen, speak, stopSpeaking } from './voice.js'

const STATUS_LABEL = {
  en: { clear: 'Clear', recheck: 'Worth a second look', not_discussed: 'Not discussed' },
  fr: { clear: 'Clair', recheck: 'À revoir', not_discussed: 'Non abordé' },
}

const state = { session: null, busy: '', error: '', draft: '', listening: null, lang: 'en', spokenTurns: 0 }
const app = document.getElementById('app')

const escape = (text) =>
  String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

function set(patch) {
  Object.assign(state, patch)
  render()
}

// Calls a resolver; a returned { error } is shown, never thrown at the user.
async function call(name, payload, busy) {
  stopListening()
  set({ busy, error: '' })
  try {
    const result = await invoke(name, payload)
    if (result?.error) return set({ busy: '', error: result.error })
    set({ busy: '', session: result.session, draft: '' })
    afterUpdate()
  } catch (error) {
    set({ busy: '', error: String(error?.message ?? error) })
  }
}

// Speaks each new interviewer turn once, and asks for the summary when due.
function afterUpdate() {
  const s = state.session
  if (!s) return
  if (s.turns.length > state.spokenTurns) {
    const last = s.turns.at(-1)
    if (last.role === 'ai') speak(last.text, s.lang)
    state.spokenTurns = s.turns.length
  }
  if (s.status === 'summarizing' && !state.busy) call('session:summarize', {}, 'summary')
}

function startListening() {
  stopSpeaking()
  const handle = listen(
    state.session.lang,
    (text) => {
      state.draft = text
      const box = document.getElementById('draft')
      if (box) box.value = text
    },
    (error) => set({ listening: null, error: `Microphone: ${error}. You can type your answer instead.` }),
  )
  set({ listening: handle })
}

function stopListening() {
  state.listening?.stop()
  state.listening = null
}

const actions = {
  start: () => call('session:start', { lang: state.lang }, 'plan'),
  listen: () => (state.listening ? (stopListening(), render()) : startListening()),
  send: () => call('session:answer', { text: state.draft, turns: state.session.turns.length }, 'answer'),
  repeat: () => speak(state.session.turns.at(-1).text, state.session.lang),
  restart: () => {
    state.spokenTurns = 0
    call('session:reset', {}, 'reset')
  },
}

function introView() {
  return `
    <h2>Explain your pull request</h2>
    <p>Two minutes, out loud, before you merge. A few questions about your own changes, then a private note on what to re-read.</p>
    <p class="muted">Only you see this conversation and its result. Your code stays in Atlassian; voice uses your browser's speech service, and you can type instead.</p>
    <div class="row">
      <label for="lang" class="muted">Language</label>
      <select id="lang">
        <option value="en" ${state.lang === 'en' ? 'selected' : ''}>English</option>
        <option value="fr" ${state.lang === 'fr' ? 'selected' : ''}>Français</option>
      </select>
      <button class="primary" data-action="start" ${state.busy ? 'disabled' : ''}>Start</button>
    </div>`
}

function conversationView(s) {
  const last = s.turns.at(-1)
  const listening = Boolean(state.listening)
  const history = s.turns
    .slice(0, -1)
    .map((t) => `<p class="turn"><strong>${t.role === 'ai' ? 'Defendable' : 'You'}:</strong> ${escape(t.text)}</p>`)
    .join('')
  return `
    <div class="progress">Question ${s.asked} of ${s.total}</div>
    <div class="question">${escape(last.text)}</div>
    <div class="row">
      ${canListen ? `<button data-action="listen" class="${listening ? 'listening' : ''}">${listening ? 'Stop listening' : 'Answer out loud'}</button>` : ''}
      <button data-action="repeat">Repeat the question</button>
    </div>
    <p></p>
    <label for="draft" class="muted">${canListen ? 'Your answer (you can correct it before sending)' : 'Your answer'}</label>
    <textarea id="draft" placeholder="${listening ? 'Listening…' : 'Speak or type your answer'}">${escape(state.draft)}</textarea>
    <div class="row"><button class="primary" data-action="send" ${state.busy ? 'disabled' : ''}>Send</button></div>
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
  else if (s.status === 'summarizing') body = '<p class="muted">Writing your private summary…</p>'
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
  if (event.target.id === 'draft') state.draft = event.target.value
  if (event.target.id === 'lang') state.lang = event.target.value
})
app.addEventListener('change', (event) => {
  if (event.target.id === 'lang') state.lang = event.target.value
})

async function boot() {
  await view.theme.enable().catch(() => {})
  render()
  set({ busy: 'load' })
  const result = await invoke('session:get').catch((e) => ({ error: String(e) }))
  if (result?.error) return set({ busy: '', error: result.error })
  // An existing session is shown as it is: its last question is not re-read.
  state.spokenTurns = result.session?.turns.length ?? 0
  set({ busy: '', session: result.session })
  afterUpdate()
}

boot()
