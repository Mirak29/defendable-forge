// Spike page: each button answers one platform question and prints the result.
import { invoke, view } from '@forge/bridge'
import { loadTranscriber, record, transcribe } from './speech.js'

const logBox = document.getElementById('log')
const log = (label, value) => {
  const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2)
  logBox.textContent += `\n\n[${new Date().toLocaleTimeString()}] ${label}\n${text}`
}
const on = (id, fn) =>
  document.getElementById(id).addEventListener('click', () => fn().catch((e) => log(`${id} failed`, String(e))))

// 1. Server side: context, diff, one Claude question, with timings.
on('server', async () => {
  const started = Date.now()
  const result = await invoke('probe')
  log(`server (${Date.now() - started} ms round trip)`, result)
  log('bridge context (untrusted, for comparison)', await view.getContext())
})

// 2. Does the iframe let us open the microphone?
on('mic', async () => {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  log('microphone', `granted, tracks: ${stream.getAudioTracks().map((t) => t.label).join(', ')}`)
  stream.getTracks().forEach((t) => t.stop())
})

// 3. On-device speech recognition: availability, install, then one phrase.
async function localSpeech(lang) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
  if (!Recognition) return log('speech recognition', 'not supported in this browser')
  const options = { langs: [lang], processLocally: true }
  const available = Recognition.available ? await Recognition.available(options) : 'available() missing'
  log(`on-device ${lang}`, `available: ${available}`)
  if (available === 'downloadable' && Recognition.install) {
    log(`on-device ${lang}`, `install: ${await Recognition.install(options)}`)
  }
  const rec = new Recognition()
  rec.lang = lang
  rec.processLocally = true
  rec.interimResults = false
  const started = Date.now()
  rec.onresult = (e) => log(`heard (${lang}, ${Date.now() - started} ms)`, e.results[0][0].transcript)
  rec.onerror = (e) => log(`recognition error (${lang})`, e.error)
  rec.start()
  log(`on-device ${lang}`, 'listening... say one sentence')
}
on('stt-fr', () => localSpeech('fr-FR'))
on('stt-en', () => localSpeech('en-US'))

// 5. Whisper in the browser: load the model through the resolver, record
// 5 seconds, transcribe. Timings tell us if a conversation is bearable.
async function whisper(language) {
  let started = Date.now()
  await loadTranscriber((name, part, parts) => {
    if (part === parts) log('model', `${name} loaded (${parts} part${parts > 1 ? 's' : ''})`)
  })
  log('whisper ready', `${Date.now() - started} ms to load (faster once cached)`)
  log('recording', 'speak now, 5 seconds...')
  const samples = await record(5)
  started = Date.now()
  const text = await transcribe(samples, language)
  log(`heard (${language}, ${Date.now() - started} ms to transcribe)`, text || '(nothing)')
}
on('whisper-fr', () => whisper('french'))
on('whisper-en', () => whisper('english'))

// 4. Speech synthesis with local voices only.
// Chrome fills the voice list asynchronously: wait for it, at most 3 s.
const loadVoices = () =>
  new Promise((resolve) => {
    const now = speechSynthesis.getVoices()
    if (now.length) return resolve(now)
    speechSynthesis.addEventListener('voiceschanged', () => resolve(speechSynthesis.getVoices()), { once: true })
    setTimeout(() => resolve(speechSynthesis.getVoices()), 3000)
  })

on('tts', async () => {
  const voices = await loadVoices()
  const local = voices.filter((v) => v.localService)
  log('voices', `${voices.length} in total, ${local.length} local:\n` + local.map((v) => `${v.name} (${v.lang})`).join('\n'))
  const voice = local.find((v) => v.lang.startsWith('en')) || local[0]
  if (!voice) return
  const utterance = new SpeechSynthesisUtterance('Why does the retry run inside the webhook handler?')
  utterance.voice = voice
  speechSynthesis.speak(utterance)
})
