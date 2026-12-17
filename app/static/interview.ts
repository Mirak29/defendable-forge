// The explain-back conversation. Hands-free like Oracle in Defendable 1.0:
// each question is read aloud, then the panel listens; at each pause the model
// judges whether the answer is over. This class holds that loop and its
// state; app.tsx hands it Forge and the browser's voice, views.tsx draws it.
import { joinAnswer, pauseToCheck } from './turn-taking'
import { spoken } from '../src/session'
import type { Listener, listen, speak } from './voice'
import { MAX_ANSWER_CHARS } from '../src/types'
import type { Feedback, ProblemCode, Reply, SessionView, Turn } from '../src/types'

export type Busy = '' | 'load' | 'plan' | 'think' | 'commit' | 'summary' | 'share' | 'reset'
export type VoiceState = 'idle' | 'speaking' | 'listening' | 'paused'
export type Failure = { code: ProblemCode; retry: () => void }

export type InterviewState = {
  session: SessionView | null
  review?: Reply['review']
  busy: Busy
  voice: VoiceState
  /** the answer so far, heard or typed */
  displaced?: string
  draft: string
  failure: Failure | null
  /** why speech recognition stopped, in its own words ("not-allowed") */
  mic: string | null
  /** the microphone was refused: no listening until they select Resume */
  blocked: boolean
  /** listening for a while without hearing a word */
  silent: boolean
  /** no AI judges this answer: it ends only when they select Continue */
  manual?: boolean
}

/** What the conversation needs from Forge and the browser. */
export type Deps = {
  drafts?: { get(key: string): string | null | undefined; set(key: string, text: string): void; delete(key: string): void }
  ask: (resolver: string, payload?: Record<string, unknown>) => Promise<Reply>
  canListen: boolean
  listen: typeof listen
  speak: typeof speak
  stopSpeaking: () => void
  /** asks the browser for the microphone; the speech error code if refused */
  askForMicrophone: () => Promise<string | null>
}

/** After this long without a word, the panel reassures and says how to move on. */
const SILENCE_HINT_MS = 20_000
const CHECK_EVERY_MS = 250
/** How long a tab waits before reading again what another tab is writing. */
const READ_AGAIN_MS = 3000

// Some browsers leave the permission promise pending until the user decides.
// Keep the original request alive only so its tracks can be stopped on grant.
async function microphone(deps: Deps) {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      deps.askForMicrophone(),
      new Promise<string>(resolve => { timer = setTimeout(() => resolve('timeout'), 8000) }),
    ])
  } catch {
    return 'unavailable'
  } finally {
    clearTimeout(timer)
  }
}

export class Interview {
  private disposed = false
  state: InterviewState
  private readonly watchers = new Set<() => void>()
  private listener: Listener | null = null
  private timer: ReturnType<typeof setInterval> | undefined
  private heard = { last: 0, since: 0, any: false, resumed: false }
  private waitingSince: number | null = null
  private judging = false
  /** the automatic check in flight, so Continue can use its result instead of paying again */
  private judgment: { text: string; turns?: number; reply: Promise<Reply> } | null = null
  private spokenTurns = 0
  private speechRun = 0
  private summaryAsked: string | null = null
  /** another tab is doing paid work: read again after this */
  private retry: ReturnType<typeof setTimeout> | undefined

  constructor(private readonly deps: Deps) {
    this.state = { session: null, busy: 'load', voice: 'idle', draft: '', failure: null, mic: null, blocked: false, silent: false }
  }

  /** For React's useSyncExternalStore. */
  subscribe = (watcher: () => void) => {
    this.watchers.add(watcher)
    return () => void this.watchers.delete(watcher)
  }

  getState = () => this.state

  private set(patch: Partial<InterviewState>) {
    this.state = { ...this.state, ...patch }
    this.watchers.forEach((watcher) => watcher())
  }

  // Keep only a tab-scoped, question-specific unsent draft. Forge iframes
  // may deny session storage; the interview must keep working in memory.
  private draft(text?: string, suffix = '') {
    const { session } = this.state
    if (session?.status !== 'asking') return ''
    const key = `defendable:${session.id}:${session.turns.length}${suffix}`
    const cache = this.deps.drafts
    if (!cache) return ''
    try {
      if (text === undefined) return cache.get(key) ?? ''
      if (text) cache.set(key, text)
      else cache.delete(key)
    } catch { /* Storage is optional. */ }
    return ''
  }

  // The hint needs no network call. Remember it with the tab's draft until
  // this answer is committed, including when storage is unavailable.
  private hinted = false

  revealHint() {
    this.pause()
    this.hinted = true
    this.draft('1', ':hint')
  }

  private clearHint() {
    this.hinted = false
    this.draft('', ':hint')
  }

  /** Where the conversation stands when the panel opens. */
  async load() {
    clearTimeout(this.retry)
    this.set({ busy: 'load', failure: null })
    const result = await this.deps.ask('session:get')
    if (result.problem) return this.fail(result.problem, () => void this.load())
    this.set({ review: result.review })
    const found = result.session ?? null
    // A conversation under way comes back paused: the browser needs a click
    // before it may speak or listen again.
    this.spokenTurns = found?.turns.length ?? 0
    this.set({ busy: '', draft: '' })
    this.adopt(found)
    this.hinted = this.draft(undefined, ':hint') === '1'
    this.set({ draft: this.draft(), voice: this.resting() })
  }

  private reviewing?: Promise<void>
  private reviewAgain = false

  /**
   * One reviewer request at a time. A refresh asked for meanwhile (the timer
   * and a visible tab can coincide) runs once more right after, so the
   * latest sharing choice always wins.
   */
  refreshReview(): Promise<void> {
    if (this.reviewing) {
      this.reviewAgain = true
      return this.reviewing
    }
    this.reviewing = (async () => {
      do {
        this.reviewAgain = false
        await this.fetchReview()
      } while (this.reviewAgain)
    })().finally(() => (this.reviewing = undefined))
    return this.reviewing
  }

  private async fetchReview() {
    const result = await this.deps.ask('session:get')
    this.set({ review: result.review ?? { badge: null }, failure: null })
    if (!result.review) this.fail(result.problem ?? 'unexpected', () => void this.refreshReview())
  }

  async start(typed = !this.deps.canListen) {
    this.set({ busy: 'plan', failure: null, mic: null })
    const { deps } = this
    const [result, mic] = await Promise.all([
      this.requestStart(typed),
      // Asked as soon as they choose to talk, not in the middle of the first question.
      !typed && deps.canListen ? microphone(deps) : null,
    ])
    if (result.problem) return this.fail(result.problem, () => void this.start(typed))
    this.spokenTurns = 0
    this.summaryAsked = null
    this.set({ busy: '', mic, blocked: mic !== null })
    this.adopt(result.session ?? null)
  }

  // While another tab starts this reflection, ask again: the server returns
  // it once it exists, without charging, and nothing falls back to the welcome.
  private async requestStart(typed: boolean): Promise<Reply> {
    const result = await this.deps.ask('session:start', { typed })
    if (!result.working || this.disposed) return result
    await new Promise(resolve => (this.retry = setTimeout(resolve, READ_AGAIN_MS)))
    return this.requestStart(typed)
  }

  /** Listening again after a pause; what was said or typed so far is kept. */
  resume() {
    this.set({ failure: null, blocked: false })
    this.startListening()
  }

  pause() {
    this.quiet()
    this.set({ voice: this.resting() })
  }

  /** Typing takes over from the voice: nothing is sent until they choose to. */
  type(value: string) {
    this.draft(value)
    this.set({ draft: value, displaced: undefined })
    if (this.state.voice === 'listening' || this.state.voice === 'speaking') this.pause()
  }

  /** The question again, without the words that led to it. */
  repeat() {
    const last = this.state.session?.turns.at(-1)
    if (!this.state.session?.typed && this.deps.canListen && last?.role === 'ai') void this.sayThenListen({ text: last.text })
  }

  /** "Send", or the shortcut: the answer is final, no waiting. */
  async send() {
    const text = this.state.draft.trim()
    if (!text || this.state.busy || text.length > MAX_ANSWER_CHARS) return
    const earlier = this.judgment
    this.quiet()
    // A refused microphone keeps its notice: the next question is typed too.
    this.set({ voice: this.resting(), busy: 'think', failure: null, mic: this.state.blocked ? this.state.mic : null })
    if (await this.judged(earlier, text)) return this.commit(text)
    const result = await this.deps.ask('session:think', { text, ...this.cursor(), final: true, explicit: true })
    if (result.problem) return this.fail(result.problem, () => void this.send())
    if (result.ready) return this.commit(text)
    this.set({ busy: '' })
    if (result.session !== undefined) this.adopt(result.session)
  }

  // A check already judging exactly these words decides for Continue.
  private async judged(earlier: Interview['judgment'], text: string) {
    if (earlier?.text.trim() !== text || earlier.turns !== this.cursor().turns) return false
    return (await earlier.reply).ready === true
  }

  async action(action: 'finish' | 'skip') {
    if (this.state.busy || this.state.draft.trim()) return
    this.pause()
    this.set({ busy: 'commit', failure: null })
    const result = await this.deps.ask('session:action', { ...this.cursor(), action })
    if (result.problem) return this.fail(result.problem, () => void this.action(action))
    this.set({ busy: '' })
    this.clearHint()
    this.adopt(result.session ?? null)
  }

  async contribute(requests: import('../src/learning/taxonomy').Requests | null) {
    if (this.state.busy) return
    const preview = JSON.stringify(this.state.session?.signals)
    this.set({ busy: 'share', failure: null })
    const result = await this.deps.ask('session:contribute', { ...this.cursor(), preview, requests, retentionDays: this.state.session?.retentionDays })
    if (result.problem) return this.fail(result.problem, () => void this.load())
    if (!result.session) return this.load()
    this.set({ busy: '' })
    this.adopt(result.session)
  }

  async feedback(update: Feedback) {
    if (this.state.busy) return
    this.set({ busy: 'share', failure: null })
    const result = await this.deps.ask('session:feedback', { ...this.cursor(), ...update })
    if (result.problem) return this.fail(result.problem, () => void this.feedback(update))
    this.set({ busy: '' })
    if (result.session) this.adopt(result.session)
  }

  /** Shows or hides the badge in the reviewer panel. */
  async share(shared: boolean) {
    if (this.state.busy) return
    this.set({ busy: 'share', failure: null })
    const badge = this.state.session?.badge
    const preview = shared && badge ? { preview: badge.message } : {}
    const result = await this.deps.ask('session:share', { ...this.cursor(), shared, ...preview })
    if (result.problem) return this.fail(result.problem, () => void this.share(shared))
    if (!result.session || this.state.session?.outdated) return this.load()
    this.set({ busy: '' })
    this.adopt(result.session)
  }

  async startOver() {
    this.quiet()
    this.set({ voice: 'idle', busy: 'reset', failure: null, mic: null })
    const result = await this.deps.ask('session:reset', this.cursor())
    if (result.problem) return this.fail(result.problem, () => void this.startOver())
    this.spokenTurns = 0
    this.summaryAsked = null
    this.set({ busy: '', draft: '', displaced: undefined })
    this.draft('')
    this.clearHint()
    this.adopt(null)
  }

  /** When the panel goes away. */
  dispose() {
    this.disposed = true
    clearTimeout(this.retry)
    this.quiet()
  }

  // Each new interviewer turn is spoken once; the summary is asked for once.
  private adopt(session: SessionView | null) {
    this.set({ session })
    if (!session || this.disposed) return
    if (session.turns.length > this.spokenTurns) this.readTurn(session)
    if (!session.outdated && session.status === 'summarizing' && this.summaryAsked !== session.id) {
      this.summaryAsked = session.id
      void this.summarize()
    }
  }

  // Another tab is paying for this work: show its result once it is saved.
  private readAgain() {
    this.retry = setTimeout(() => {
      this.summaryAsked = null
      if (!this.disposed) void this.load()
    }, READ_AGAIN_MS)
  }

  private readTurn(session: SessionView) {
    this.spokenTurns = session.turns.length
    this.set({ manual: false })
    const last = session.turns.at(-1)
    if (this.state.blocked) this.set({ voice: this.resting() })
    else if (!session.typed && this.deps.canListen && last?.role === 'ai') void this.sayThenListen(last)
  }

  private async summarize() {
    this.set({ busy: 'summary', failure: null })
    const result = await this.deps.ask('session:summarize', this.cursor())
    if (result.problem) return this.fail(result.problem, () => void this.summarize())
    if (result.working) return this.readAgain()
    this.set({ busy: '' })
    this.adopt(result.session ?? null)
  }

  // Reads the interviewer's turn aloud, then listens for the answer.
  private async sayThenListen(turn: Pick<Turn, 'lead' | 'text'>) {
    this.quiet()
    const run = this.speechRun
    this.set({ voice: 'speaking' })
    await this.deps.speak(spoken(turn))
    if (run !== this.speechRun) return // paused, repeated or answered meanwhile
    if (this.deps.canListen && !this.state.blocked && this.state.session?.status === 'asking') this.startListening()
    else this.set({ voice: this.resting() })
  }

  private startListening() {
    const current = this.state.session
    if (current?.typed || !this.deps.canListen || current?.status !== 'asking') return
    this.quiet()
    const before = this.state.draft
    this.heard = { last: Date.now(), since: Date.now(), any: false, resumed: Boolean(before.trim()) }
    this.set({ silent: false, mic: null })
    const run = this.speechRun
    this.listener = this.deps.listen(
      (text) => { if (run === this.speechRun) this.hear(joinAnswer(before, text)) },
      (code) => { if (run === this.speechRun) this.lose(code) },
      current.vocabulary,
    )
    this.timer = setInterval(() => this.checkPause(), CHECK_EVERY_MS)
    this.set({ voice: 'listening' })
  }

  private hear(draft: string) {
    this.heard.last = Date.now()
    this.heard.any = true
    this.waitingSince = null // they went on: an earlier "still thinking" is over
    this.draft(draft)
    this.set({ draft, silent: false })
  }

  private lose(code: string) {
    this.stopListening()
    this.set({ voice: 'paused', mic: code, blocked: true })
  }

  private hintAfterSilence(now: number) {
    if (!this.heard.any && !this.state.silent && now - this.heard.since > SILENCE_HINT_MS) this.set({ silent: true })
  }

  // A few times a second: is this pause worth asking the model about?
  private checkPause() {
    if (this.judging || this.state.busy || this.state.manual) return
    if (this.state.draft.trim().length > MAX_ANSWER_CHARS) return this.pause()
    const now = Date.now()
    this.hintAfterSilence(now)
    // Taken up again after a pause: wait for new words before judging.
    if (this.heard.resumed && !this.heard.any) return
    const verdict = pauseToCheck({ text: this.state.draft, lastSpeechAt: this.heard.last, now, waitingSince: this.waitingSince })
    if (verdict) void this.judge(verdict === 'final')
  }

  // Asks the model whether the answer is over, while still listening.
  private async judge(final: boolean) {
    const text = this.state.draft
    const askedAt = Date.now()
    const run = this.speechRun
    this.judging = true
    const reply = this.deps.ask('session:think', { text, ...this.cursor(), final })
    const judgment = { text, turns: this.cursor().turns, reply }
    this.judgment = judgment
    const result = await reply
    if (this.judgment === judgment) this.judgment = null
    if (result.manual) this.set({ manual: true })
    if (run !== this.speechRun) return
    this.judging = false
    if (this.listener) this.weigh(result, text, askedAt) // else paused, typed or stopped meanwhile
  }

  private weigh(result: Reply, text: string, askedAt: number) {
    if (result.problem) return this.fail(result.problem, () => void this.send())
    if (result.wait) {
      this.waitingSince ??= Date.now()
      return
    }
    // They took up the thread while the model was thinking: the answer goes on.
    if (this.heard.last > askedAt || this.state.draft !== text) return
    if (result.ready) return void this.commit(text)
    if (result.session !== undefined) this.adopt(result.session)
  }

  // Applies the move prepared for exactly this answer.
  private async commit(text: string) {
    this.stopListening()
    this.set({ busy: 'commit', failure: null })
    const result = await this.deps.ask('session:commit', { ...this.cursor(), text, hinted: this.hinted })
    if (result.problem) return this.fail(result.problem, () => void this.commit(text))
    this.set({ busy: '' })
    if (result.stale) return this.startListening() // they spoke again: the answer goes on
    this.draft('')
    this.clearHint()
    this.set({ draft: '' })
    this.adopt(result.session ?? null)
  }

  private fail(code: ProblemCode, retry: () => void): void | Promise<void> {
    this.quiet()
    if (code === 'access') {
      this.set({
        session: null, displaced: undefined, draft: '', busy: '', voice: 'idle',
        failure: { code, retry: () => void this.load() },
      })
      return
    }
    if (code === 'outdated') {
      this.set({ busy: '', failure: { code, retry: () => void this.load() } })
      return
    }
    if (code === 'conflict') {
      this.draft('')
      this.set({ displaced: this.state.draft, draft: '' })
      return this.load().then(() => {
        if (!this.state.failure) this.set({ failure: { code, retry: () => void this.load() } })
      })
    }
    this.set({ busy: '', failure: { code, retry }, voice: this.resting() })
  }

  // The voice when nobody has the floor: paused if they can take it up again.
  private resting(): VoiceState {
    return this.deps.canListen && !this.state.session?.typed && this.state.session?.status === 'asking' ? 'paused' : 'idle'
  }

  private cursor() {
    const session = this.state.session
    const cursor = { id: session?.id, turns: session?.turns.length }
    return session?.summaryRevision ? { ...cursor, summaryRevision: session.summaryRevision } : cursor
  }

  private stopListening() {
    this.speechRun++
    this.listener?.stop()
    this.listener = null
    clearInterval(this.timer)
    this.timer = undefined
    this.waitingSince = null
    this.judging = false
  }

  private quiet() {
    this.stopListening()
    this.deps.stopSpeaking()
  }
}
