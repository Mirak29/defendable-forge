// The browser's voice: speaking, and listening with the browser's speech
// recognition (online in Chrome and Edge), in English.

const SPEECH_LANG = 'en-US'

// The Web Speech recognition API is not in TypeScript's DOM types yet.
type RecognitionResult = { 0: { transcript: string } }
type RecognitionEvent = { results: ArrayLike<RecognitionResult> }
type Recognition = {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: RecognitionEvent) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
}
type RecognitionClass = new () => Recognition
const speechWindow = window as unknown as {
  SpeechRecognition?: RecognitionClass
  webkitSpeechRecognition?: RecognitionClass
}
const RecognitionImpl = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition
export const canListen = Boolean(RecognitionImpl)

type VoiceLike = Pick<SpeechSynthesisVoice, 'name' | 'lang' | 'localService'>

let voices: VoiceLike[] = []
const loadVoices = () => (voices = globalThis.speechSynthesis?.getVoices() ?? [])
loadVoices()
globalThis.speechSynthesis?.addEventListener?.('voiceschanged', loadVoices)

/**
 * The most natural English voice: Edge's neural voices, then Chrome's
 * Google voices, then any English voice, American English first.
 */
export function pickVoice<V extends VoiceLike>(available: V[] = voices as V[]): V | null {
  const code = SPEECH_LANG
  const norm = (v: V) => v.lang.replace('_', '-')
  const ofLang = available.filter((v) => norm(v).startsWith(code.slice(0, 2)))
  const exact = (v: V) => norm(v) === code
  return (
    ofLang.find((v) => /natural/i.test(v.name) && exact(v)) ??
    ofLang.find((v) => /natural|online/i.test(v.name)) ??
    ofLang.find((v) => /google/i.test(v.name) && exact(v)) ??
    ofLang.find((v) => /google/i.test(v.name)) ??
    ofLang.find(exact) ??
    ofLang[0] ??
    null
  )
}

// Chrome stops long utterances and can drop an utterance it no longer
// references: speak sentence by sentence and keep every utterance here.
let queue: SpeechSynthesisUtterance[] = []
let finishReading: (() => void) | undefined

export function splitSentences(text: string): string[] {
  return text.match(/[^.!?…]+[.!?…]*\s*/g)?.map((s) => s.trim()).filter(Boolean) ?? []
}

/**
 * Reads the text aloud, one sentence after the other. Resolves when every
 * sentence is over, or as soon as speech is stopped.
 */
export function speak(text: string): Promise<void> {
  if (!globalThis.speechSynthesis) return Promise.resolve()
  stopSpeaking()
  const voice = pickVoice() as SpeechSynthesisVoice | null
  queue = splitSentences(text).map((sentence) => {
    const utterance = new SpeechSynthesisUtterance(sentence)
    utterance.lang = SPEECH_LANG
    if (voice) utterance.voice = voice
    return utterance
  })
  const mine = queue
  if (!mine.length) return Promise.resolve()
  const done = new Promise<void>((resolve) => {
    finishReading = resolve
    // One failed sentence never cuts the others: only all of them end the turn.
    let left = mine.length
    const over = () => {
      if (--left === 0) resolve()
    }
    mine.forEach((u) => {
      u.onend = over
      u.onerror = (event) => (event.error === 'interrupted' || event.error === 'canceled' ? resolve() : over())
    })
  })
  // Chrome pauses long speech after about 15 s: nudging it keeps it going.
  const keepAlive = setInterval(() => {
    if (!speechSynthesis.speaking) return
    speechSynthesis.pause()
    speechSynthesis.resume()
  }, 10_000)
  mine.forEach((u) => speechSynthesis.speak(u))
  return done.finally(() => {
    clearInterval(keepAlive)
    if (queue === mine) {
      queue = []
      finishReading = undefined
    }
  })
}

export const stopSpeaking = () => {
  // Some engines cancel silently. Release the outstanding promise and timer.
  finishReading?.()
  finishReading = undefined
  globalThis.speechSynthesis?.cancel()
  queue = []
}

export type Listener = { stop(): void }

/** Everything heard since this session began, settled or still being heard. */
const wordsOf = (event: RecognitionEvent) =>
  Array.from(event.results, (result) => result[0].transcript).join(' ').replace(/\s+/g, ' ').trim()

function beginRecognition(current: Recognition) {
  try {
    current.start()
  } catch {
    // Wait until the caller has received the listener before reporting failure.
    queueMicrotask(() => current.onerror?.({ error: 'service-not-allowed' }))
  }
}

/**
 * Listens until stop() is called. One session hears the whole answer, pauses
 * included. When the browser ends it anyway, listening starts again after
 * the words shown so far: Chrome can end a session without settling them.
 * onText receives the whole text so far.
 */
export function listen(onText: (text: string) => void, onError: (error: string) => void): Listener {
  if (!RecognitionImpl) throw new Error('This browser cannot recognize speech.')
  const Impl = RecognitionImpl
  let text = ''
  let active = true
  let rec: Recognition | null = null

  const startSession = () => {
    const before = text
    const current = new Impl()
    rec = current
    current.lang = SPEECH_LANG
    current.continuous = true
    current.interimResults = true
    const live = () => active && rec === current
    current.onresult = (event) => {
      if (!live()) return
      text = `${before} ${wordsOf(event)}`.trim()
      onText(text)
    }
    current.onerror = (event) => {
      // Silence only ends the session. stop() already ignores our own aborts:
      // any other error waits until the user chooses to restart.
      if (!live() || event.error === 'no-speech') return
      active = false
      onError(event.error)
    }
    current.onend = () => {
      if (live()) startSession()
    }
    beginRecognition(current)
  }

  startSession()
  return {
    stop() {
      active = false
      rec?.stop()
    },
  }
}
