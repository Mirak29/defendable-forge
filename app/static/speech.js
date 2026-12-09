// In-browser speech to text with Whisper tiny. Nothing leaves the browser:
// the model and the WASM runtime come from our own Forge resolver, chunk by
// chunk, through transformers.js' fetch hook.
import { invoke } from '@forge/bridge'
import { pipeline, env } from '@huggingface/transformers'

const MODEL_ID = 'defendable/whisper-tiny'
const WASM_URL = 'https://defendable.invalid/ort/ort-wasm-simd-threaded.wasm'

const base64ToBytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))

// Downloads one asset from the resolver, joining its chunks.
async function loadAsset(name, onProgress) {
  const first = await invoke('asset', { name, part: 0 })
  if (first.error) throw new Error(first.error)
  const bytes = new Uint8Array(first.size)
  const head = base64ToBytes(first.data)
  bytes.set(head, 0)
  let offset = head.length
  onProgress?.(name, 1, first.parts)
  for (let part = 1; part < first.parts; part++) {
    const chunk = await invoke('asset', { name, part })
    if (chunk.error) throw new Error(chunk.error)
    const data = base64ToBytes(chunk.data)
    bytes.set(data, offset)
    offset += data.length
    onProgress?.(name, part + 1, first.parts)
  }
  return bytes
}

// Maps any URL transformers.js asks for to our asset name.
export function assetNameFromUrl(url) {
  const text = String(url)
  const marker = '/resolve/main/'
  if (text.includes(marker)) return text.slice(text.indexOf(marker) + marker.length)
  return text.slice(text.lastIndexOf('/') + 1)
}

let transcriberPromise = null

export function loadTranscriber(onProgress) {
  if (transcriberPromise) return transcriberPromise
  env.allowLocalModels = false
  env.fetch = async (url) => new Response(await loadAsset(assetNameFromUrl(url), onProgress))
  env.backends.onnx.wasm.wasmPaths = {
    mjs: new URL('./ort-wasm-simd-threaded.mjs', location.href).href,
    wasm: WASM_URL,
  }
  env.backends.onnx.wasm.numThreads = 1
  transcriberPromise = pipeline('automatic-speech-recognition', MODEL_ID, { dtype: 'q8', device: 'wasm' })
  return transcriberPromise
}

// Records the microphone for `seconds`, returns 16 kHz mono samples.
export async function record(seconds) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const recorder = new MediaRecorder(stream)
  const chunks = []
  recorder.ondataavailable = (e) => chunks.push(e.data)
  const stopped = new Promise((resolve) => (recorder.onstop = resolve))
  recorder.start()
  await new Promise((resolve) => setTimeout(resolve, seconds * 1000))
  recorder.stop()
  await stopped
  stream.getTracks().forEach((t) => t.stop())
  const audio = await new Blob(chunks).arrayBuffer()
  const context = new AudioContext({ sampleRate: 16000 })
  const decoded = await context.decodeAudioData(audio)
  await context.close()
  return decoded.getChannelData(0)
}

export async function transcribe(samples, language) {
  const transcriber = await loadTranscriber()
  const result = await transcriber(samples, { language, task: 'transcribe' })
  return result.text.trim()
}
