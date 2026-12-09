// The browser's voice: speaking, and listening with the browser's speech
// recognition (online in Chrome and Edge).

const SPEECH_LANG = { en: 'en-US', fr: 'fr-FR' }

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
export const canListen = Boolean(Recognition)

let voices = []
const loadVoices = () => (voices = speechSynthesis.getVoices())
loadVoices()
speechSynthesis.addEventListener?.('voiceschanged', loadVoices)

// The most natural voice of the language: Edge's neural voices, then
// Chrome's Google voices, then any voice of the language.
export function pickVoice(lang, available = voices) {
  const code = SPEECH_LANG[lang] ?? 'en-US'
  const ofLang = available.filter((v) => v.lang.replace('_', '-').startsWith(code.slice(0, 2)))
  const exact = (v) => v.lang.replace('_', '-') === code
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
let queue = []

export function splitSentences(text) {
  return String(text).match(/[^.!?…]+[.!?…]*\s*/g)?.map((s) => s.trim()).filter(Boolean) ?? []
}

/**
 * Reads the text aloud, one sentence after the other. Resolves when the
 * last sentence has been said, or when speech is stopped or fails.
 */
export function speak(text, lang) {
  speechSynthesis.cancel()
  const voice = pickVoice(lang)
  queue = splitSentences(text).map((sentence) => {
    const utterance = new SpeechSynthesisUtterance(sentence)
    utterance.lang = SPEECH_LANG[lang] ?? 'en-US'
    if (voice) utterance.voice = voice
    return utterance
  })
  if (!queue.length) return Promise.resolve()
  const mine = queue
  const done = new Promise((resolve) => {
    // Every sentence ends (or fails) on its own; only when all of them are
    // over is the turn said. One failed sentence never cuts the others.
    let left = mine.length
    const over = () => --left === 0 && resolve()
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
  return done.finally(() => clearInterval(keepAlive))
}

export const stopSpeaking = () => {
  speechSynthesis.cancel()
  queue = []
}

/**
 * Listens until stop() is called. The browser recognizes one phrase at a
 * time (its most accurate mode); each time it ends, listening starts again
 * and the phrases add up. onText(text) receives the whole text so far.
 */
export function listen(lang, onText, onError) {
  let finished = ''
  let active = true
  let rec = null

  const startPhrase = () => {
    rec = new Recognition()
    rec.lang = SPEECH_LANG[lang] ?? 'en-US'
    rec.continuous = false
    rec.interimResults = true
    rec.onresult = (event) => {
      let interim = ''
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const piece = event.results[i][0].transcript
        if (event.results[i].isFinal) finished = `${finished} ${piece}`.trim()
        else interim += piece
      }
      onText(`${finished} ${interim}`.trim())
    }
    rec.onerror = (event) => {
      if (event.error === 'no-speech' || event.error === 'aborted') return
      active = false
      onError(event.error)
    }
    rec.onend = () => active && startPhrase()
    rec.start()
  }

  startPhrase()
  return {
    stop() {
      active = false
      rec?.stop()
    },
  }
}
