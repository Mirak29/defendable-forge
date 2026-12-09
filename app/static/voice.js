// The browser's voice: speaking with a local voice, listening with the
// browser's speech recognition (online in Chrome and Edge).

const SPEECH_LANG = { en: 'en-US', fr: 'fr-FR' }

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
export const canListen = Boolean(Recognition)

let voices = []
const loadVoices = () => (voices = speechSynthesis.getVoices())
loadVoices()
speechSynthesis.addEventListener?.('voiceschanged', loadVoices)

/** Reads the text aloud with a local voice of the language, if there is one. */
export function speak(text, lang) {
  speechSynthesis.cancel()
  const code = SPEECH_LANG[lang] ?? 'en-US'
  const voice = voices.find((v) => v.localService && v.lang === code) ?? voices.find((v) => v.lang.startsWith(code.slice(0, 2)))
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = code
  if (voice) utterance.voice = voice
  speechSynthesis.speak(utterance)
}

export const stopSpeaking = () => speechSynthesis.cancel()

/**
 * Listens until stop() is called, even across the pauses where the browser
 * ends recognition by itself. onText(text) receives the whole text so far.
 */
export function listen(lang, onText, onError) {
  const rec = new Recognition()
  rec.lang = SPEECH_LANG[lang] ?? 'en-US'
  rec.continuous = true
  rec.interimResults = true
  let finished = ''
  let active = true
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
  rec.onend = () => active && rec.start()
  rec.start()
  return {
    stop() {
      active = false
      rec.stop()
    },
  }
}
