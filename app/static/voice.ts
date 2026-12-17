// The browser's voice: speaking, and listening with the browser's speech
// recognition (online in Chrome and Edge), in English.

const SPEECH_LANG = 'en-US'

// The Web Speech recognition API is not in TypeScript's DOM types yet.
type RecognitionResult = { isFinal: boolean; 0: { transcript: string } }
type RecognitionEvent = { resultIndex: number; results: ArrayLike<RecognitionResult> }
type Recognition = {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: ((event: RecognitionEvent) => void) | null
  onerror: ((event: { error: string }) => void) | null
  onend: (() => void) | null
  /** contextual biasing: words to hear more readily (experimental, Chrome) */
  phrases?: unknown[]
  start(): void
  stop(): void
}
type RecognitionClass = new () => Recognition
type PhraseClass = new (phrase: string, boost: number) => unknown
const speechWindow = window as unknown as {
  SpeechRecognition?: RecognitionClass
  webkitSpeechRecognition?: RecognitionClass
  SpeechRecognitionPhrase?: PhraseClass
}
const RecognitionImpl = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition
export const canListen = Boolean(RecognitionImpl)

// Contextual biasing, until the browser says it does not support it.
const BOOST = 3
let biasing = Boolean(speechWindow.SpeechRecognitionPhrase)
function biasTowards(rec: Recognition, terms: string[]) {
  const Phrase = speechWindow.SpeechRecognitionPhrase
  if (!biasing || !Phrase || !terms.length) return
  try {
    rec.phrases = terms.map((term) => new Phrase(term, BOOST))
  } catch {
    biasing = false
  }
}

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

/** The words the browser settled on in this event, and those it is still hearing. */
function readResults(event: RecognitionEvent): { settled: string; interim: string } {
  let settled = ''
  let interim = ''
  for (let i = event.resultIndex; i < event.results.length; i++) {
    const result = event.results[i]
    if (!result) continue
    if (result.isFinal) settled = `${settled} ${result[0].transcript}`.trim()
    else interim += result[0].transcript
  }
  return { settled, interim }
}

function skipRecognitionError(code: string) {
  if (code === 'phrases-not-supported') {
    biasing = false
    return true
  }
  // stop() already ignores our own aborts. An external abort must pause
  // recognition until the user explicitly chooses to restart it.
  return code === 'no-speech'
}

function beginRecognition(current: Recognition) {
  try {
    current.start()
  } catch {
    // Wait until the caller has received the listener before reporting failure.
    queueMicrotask(() => current.onerror?.({ error: 'service-not-allowed' }))
  }
}

/**
 * Listens until stop() is called. The browser recognizes one phrase at a
 * time (its most accurate mode); each time it ends, listening starts again
 * and the phrases add up. onText receives the whole text so far.
 */
export function listen(
  onText: (text: string) => void,
  onError: (error: string) => void,
  vocabulary: string[] = [],
): Listener {
  if (!RecognitionImpl) throw new Error('This browser cannot recognize speech.')
  const Impl = RecognitionImpl
  let finished = ''
  let active = true
  let rec: Recognition | null = null

  const startPhrase = () => {
    const current = new Impl()
    rec = current
    current.lang = SPEECH_LANG
    current.continuous = false
    current.interimResults = true
    biasTowards(current, vocabulary)
    const live = () => active && rec === current
    current.onresult = (event) => {
      if (!live()) return
      const { settled, interim } = readResults(event)
      finished = `${finished} ${settled}`.trim()
      onText(`${finished} ${interim}`.trim())
    }
    current.onerror = (event) => {
      if (!live()) return
      if (skipRecognitionError(event.error)) return
      active = false
      onError(event.error)
    }
    current.onend = () => {
      if (live()) startPhrase()
    }
    beginRecognition(current)
  }

  startPhrase()
  return {
    stop() {
      active = false
      rec?.stop()
    },
  }
}
