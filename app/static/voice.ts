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

// Chrome can drop an utterance it no longer references: keep the current one.
let uttering: SpeechSynthesisUtterance | undefined
let interrupt: (() => void) | undefined

/** A breath between two sentences, as a person would take. */
export const SENTENCE_PAUSE_MS = 350

export function splitSentences(text: string): string[] {
  return text.match(/[^.!?…]+[.!?…]*\s*/g)?.map((s) => s.trim()).filter(Boolean) ?? []
}

// Resolves when the sentence is over. A failed sentence never cuts the others.
const say = (sentence: string, voice: SpeechSynthesisVoice | null) =>
  new Promise<void>((resolve) => {
    const utterance = new SpeechSynthesisUtterance(sentence)
    uttering = utterance
    utterance.lang = SPEECH_LANG
    if (voice) utterance.voice = voice
    utterance.onend = () => resolve()
    utterance.onerror = (event) => {
      if (event.error === 'interrupted' || event.error === 'canceled') interrupt?.()
      resolve()
    }
    speechSynthesis.speak(utterance)
  })

const breath = () => new Promise<void>((resolve) => setTimeout(resolve, SENTENCE_PAUSE_MS))

// Chrome pauses long speech after about 15 s: nudging it keeps it going.
const keepSpeaking = () =>
  setInterval(() => {
    if (!speechSynthesis.speaking) return
    speechSynthesis.pause()
    speechSynthesis.resume()
  }, 10_000)

/**
 * Reads the text aloud, one sentence after the other, with a breath between
 * them. Resolves when every sentence is over, or as soon as speech is stopped.
 */
export async function speak(text: string): Promise<void> {
  if (!globalThis.speechSynthesis) return
  stopSpeaking()
  const voice = pickVoice() as SpeechSynthesisVoice | null
  let stopped = false
  const stop = new Promise<void>((resolve) => {
    interrupt = () => {
      stopped = true
      resolve()
    }
  })
  const nudges = keepSpeaking()
  for (const [i, sentence] of splitSentences(text).entries()) {
    if (i) await Promise.race([stop, breath()])
    if (stopped) break
    await Promise.race([stop, say(sentence, voice)])
  }
  clearInterval(nudges)
}

export const stopSpeaking = () => {
  // Some engines cancel silently: release the reading under way ourselves.
  interrupt?.()
  interrupt = undefined
  uttering = undefined
  globalThis.speechSynthesis?.cancel()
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
