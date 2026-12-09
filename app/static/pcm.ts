// Records the microphone as raw PCM 16-bit mono at 24 kHz, the format
// Meta's transcription expects, and returns it base64-encoded.

export async function recordPcm24k(seconds: number): Promise<string> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } })
  const context = new AudioContext({ sampleRate: 24000 })
  const source = context.createMediaStreamSource(stream)
  // ScriptProcessorNode is deprecated but needs no extra module file.
  const processor = context.createScriptProcessor(4096, 1, 1)
  const chunks: Int16Array[] = []
  processor.onaudioprocess = (event) => {
    const input = event.inputBuffer.getChannelData(0)
    const pcm = new Int16Array(input.length)
    for (let i = 0; i < input.length; i++) pcm[i] = Math.max(-1, Math.min(1, input[i] ?? 0)) * 0x7fff
    chunks.push(pcm)
  }
  source.connect(processor)
  processor.connect(context.destination)
  await new Promise((resolve) => setTimeout(resolve, seconds * 1000))
  processor.disconnect()
  source.disconnect()
  stream.getTracks().forEach((t) => t.stop())
  await context.close()

  const total = chunks.reduce((n, c) => n + c.length, 0)
  const bytes = new Uint8Array(total * 2)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(new Uint8Array(chunk.buffer), offset)
    offset += chunk.byteLength
  }
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}
