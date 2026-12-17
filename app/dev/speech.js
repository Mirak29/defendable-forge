// Loaded only by the localhost test server, before the app module.
// No audio devices, speech services or synthesis are used in this mode.
const fakeDevice = { getUserMedia: async () => ({ getTracks: () => [] }) }
Object.defineProperty(navigator, 'mediaDevices', { value: fakeDevice })
Object.defineProperty(window, 'speechSynthesis', { value: {
  getVoices: () => [], cancel() {}, speak(u) { queueMicrotask(() => u.onend()) },
} })
window.SpeechSynthesisUtterance = class {}
let active
window.SpeechRecognition = class {
  start() { active = this }
  stop() { active = undefined }
}
function control(title, action) {
  const button = document.createElement('button')
  button.textContent = title
  button.onclick = () => { if (active) action(active) }
  document.body.append(button)
}
control('Simulate phrase', rec => {
  rec.onresult({ resultIndex: 0, results: [{ isFinal: true, 0: { transcript: 'The timeout should be five seconds.' } }] })
  rec.onend()
})
for (const error of ['aborted', 'network']) {
  control('Simulate ' + error, rec => {
    rec.onerror({ error })
    rec.onend()
  })
}
