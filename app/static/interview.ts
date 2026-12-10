// The explain-back conversation. Hands-free like Oracle in Defendable 1.0:
// each question is read aloud, then the panel listens; at each pause the model
// judges whether the answer is over. This class holds that loop and its
// state; app.tsx hands it Forge and the browser's voice, views.tsx draws it.
import { isRefused } from './copy'
import { joinAnswer, pauseToCheck } from './turn-taking'
import { spoken } from '../src/session'
import type { Listener, listen, speak } from './voice'
import type { ProblemCode, Reply, SessionView, Turn } from '../src/types'

export type Busy = '' | 'load' | 'plan' | 'think' | 'commit' | 'summary' | 'share' | 'reset'
export type VoiceState = 'idle' | 'speaking' | 'listening' | 'paused'
export type Failure = { code: ProblemCode; retry: () => void }

export type InterviewState = {
  session: SessionView | null
  busy: Busy
  voice: VoiceState
  /** the answer so far, heard or typed */
  draft: string
  failure: Failure | null
  /** why speech recognition stopped, in its own words ("not-allowed") */
  mic: string | null
  /** the microphone was refused: no listening until they select Resume */
  blocked: boolean
  /** listening for a while without hearing a word */
  silent: boolean
}

/** What the conversation needs from Forge and the browser. */
export type Deps = {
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

export class Interview {
  state: InterviewState
  private readonly watchers = new Set<() => void>()
  private listener: Listener | null = null
  private timer: ReturnType<typeof setInterval> | undefined
  private heard = { last: 0, since: 0, any: false, resumed: false }
  private waitingSince: number | null = null
  private judging = false
  private spokenTurns = 0
  private speechRun = 0
  private summaryAsked: string | null = null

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

  /** Where the conversation stands when the panel opens. */
  async load() {
    this.set({ busy: 'load', failure: null })
    const result = await this.deps.ask('session:get')
    if (result.problem) return this.fail(result.problem, () => void this.load())
    const found = result.session ?? null
    // A conversation under way comes back paused: the browser needs a click
    // before it may speak or listen again.
    this.spokenTurns = found?.turns.length ?? 0
    this.set({ busy: '' })
    this.adopt(found)
    this.set({ voice: this.resting() })
  }

  async start() {
    this.set({ busy: 'plan', failure: null, mic: null })
    const { deps } = this
    const [result, mic] = await Promise.all([
      deps.ask('session:start'),
      // Asked as soon as they choose to talk, not in the middle of the first question.
      deps.canListen ? deps.askForMicrophone() : null,
    ])
    if (result.problem) return this.fail(result.problem, () => void this.start())
    this.spokenTurns = 0
    this.summaryAsked = null
    this.set({ busy: '', mic, blocked: mic !== null && isRefused(mic) })
    this.adopt(result.session ?? null)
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
    this.set({ draft: value })
    if (this.state.voice === 'listening' || this.state.voice === 'speaking') this.pause()
  }

  /** The question again, without the words that led to it. */
  repeat() {
    const last = this.state.session?.turns.at(-1)
    if (last?.role === 'ai') void this.sayThenListen({ text: last.text })
  }

  /** "Send", or the shortcut: the answer is final, no waiting. */
  async send() {
    const text = this.state.draft.trim()
    if (!text || this.state.busy) return
    this.quiet()
    // A refused microphone keeps its notice: the next question is typed too.
    this.set({ voice: this.resting(), busy: 'think', failure: null, mic: this.state.blocked ? this.state.mic : null })
    const result = await this.deps.ask('session:think', { text, turns: this.turns(), final: true })
    if (result.problem) return this.fail(result.problem, () => void this.send())
    if (result.ready) return this.commit(text)
    this.set({ busy: '' })
    if (result.session !== undefined) this.adopt(result.session)
  }

  /** Shows or hides their badge in the merge check. */
  async share(shared: boolean) {
    this.set({ busy: 'share', failure: null })
    const result = await this.deps.ask('session:share', { shared })
    if (result.problem) return this.fail(result.problem, () => void this.share(shared))
    this.set({ busy: '' })
    if (result.session !== undefined) this.adopt(result.session)
  }

  async startOver() {
    this.quiet()
    this.set({ voice: 'idle', busy: 'reset', failure: null, mic: null })
    const result = await this.deps.ask('session:reset')
    if (result.problem) return this.fail(result.problem, () => void this.startOver())
    this.spokenTurns = 0
    this.summaryAsked = null
    this.set({ busy: '', draft: '' })
    this.adopt(null)
  }

  /** When the panel goes away. */
  dispose() {
    this.quiet()
  }

  // Each new interviewer turn is spoken once; the summary is asked for once.
  private adopt(session: SessionView | null) {
    this.set({ session })
    if (!session) return
    if (session.turns.length > this.spokenTurns) {
      this.spokenTurns = session.turns.length
      const last = session.turns.at(-1)
      if (last?.role === 'ai') void this.sayThenListen(last)
    }
    if (session.status === 'summarizing' && this.summaryAsked !== session.id) {
      this.summaryAsked = session.id
      void this.summarize()
    }
  }

  private async summarize() {
    this.set({ busy: 'summary', failure: null })
    const result = await this.deps.ask('session:summarize')
    if (result.problem) return this.fail(result.problem, () => void this.summarize())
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
    if (!this.deps.canListen || current?.status !== 'asking') return
    this.quiet()
    const before = this.state.draft
    this.heard = { last: Date.now(), since: Date.now(), any: false, resumed: Boolean(before.trim()) }
    this.set({ silent: false, mic: null })
    this.listener = this.deps.listen(
      (text) => this.hear(joinAnswer(before, text)),
      (code) => this.lose(code),
      current.vocabulary,
    )
    this.timer = setInterval(() => this.checkPause(), CHECK_EVERY_MS)
    this.set({ voice: 'listening' })
  }

  private hear(draft: string) {
    this.heard.last = Date.now()
    this.heard.any = true
    this.waitingSince = null // they went on: an earlier "still thinking" is over
    this.set({ draft, silent: false })
  }

  private lose(code: string) {
    this.stopListening()
    this.set({ voice: 'paused', mic: code, blocked: isRefused(code) })
  }

  // A few times a second: is this pause worth asking the model about?
  private checkPause() {
    if (this.judging || this.state.busy) return
    const now = Date.now()
    if (!this.heard.any && !this.state.silent && now - this.heard.since > SILENCE_HINT_MS) this.set({ silent: true })
    // Taken up again after a pause: wait for new words before judging.
    if (this.heard.resumed && !this.heard.any) return
    const verdict = pauseToCheck({ text: this.state.draft, lastSpeechAt: this.heard.last, now, waitingSince: this.waitingSince })
    if (verdict) void this.judge(verdict === 'final')
  }

  // Asks the model whether the answer is over, while still listening.
  private async judge(final: boolean) {
    const text = this.state.draft
    const askedAt = Date.now()
    this.judging = true
    const result = await this.deps.ask('session:think', { text, turns: this.turns(), final })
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
    const result = await this.deps.ask('session:commit', { text })
    if (result.problem) return this.fail(result.problem, () => void this.commit(text))
    this.set({ busy: '' })
    if (result.stale) return this.startListening() // they spoke again: the answer goes on
    this.set({ draft: '' })
    this.adopt(result.session ?? null)
  }

  private fail(code: ProblemCode, retry: () => void) {
    this.quiet()
    this.set({ busy: '', failure: { code, retry }, voice: this.resting() })
  }

  // The voice when nobody has the floor: paused if they can take it up again.
  private resting(): VoiceState {
    return this.deps.canListen && this.state.session?.status === 'asking' ? 'paused' : 'idle'
  }

  private turns() {
    return this.state.session?.turns.length ?? 0
  }

  private stopListening() {
    this.listener?.stop()
    this.listener = null
    clearInterval(this.timer)
    this.timer = undefined
    this.waitingSince = null
    this.judging = false
  }

  private quiet() {
    this.speechRun++
    this.stopListening()
    this.deps.stopSpeaking()
  }
}
