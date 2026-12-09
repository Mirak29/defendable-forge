// Speech to text with Meta's Muse Voice Transcribe, as Defendable 1.0 used
// it: one WebSocket, a configuration message, raw PCM 16-bit mono 24 kHz,
// then "endStream". Here the whole answer is already recorded, so it is sent
// at once and the final transcripts are joined.

export const ASR_URL = 'wss://api.meta.ai/v1/asr/realtime'
export const ASR_MODEL = 'muse-voice-transcribe-1.0'
const FRAME_BYTES = 9600 // 200 ms of 24 kHz 16-bit mono
const TIMEOUT_MS = 20_000

export type AsrOptions = { key: string; language: 'English' | 'French'; keywords?: string[] }

type AsrMessage = { type?: string; sessionId?: string; transcript?: string; final?: boolean; message?: string }

/**
 * The text of every completed turn ("speechComplete"), in order, plus the
 * words of a turn still in progress when the stream ended (its latest
 * cumulative partial transcript).
 */
export function finalText(messages: AsrMessage[]): string {
  const parts: string[] = []
  let partial = ''
  for (const m of messages) {
    if (m.type === 'speechComplete') {
      parts.push((m.transcript ?? '').trim())
      partial = ''
    } else if (m.type === 'transcript' && !m.final) {
      partial = (m.transcript ?? '').trim()
    }
  }
  return [...parts, partial].filter(Boolean).join(' ')
}

export function transcribePcm(pcm: Uint8Array, { key, language, keywords = [] }: AsrOptions): Promise<{ text: string; ms: number; messages: AsrMessage[] }> {
  const started = Date.now()
  return new Promise((resolve, reject) => {
    const messages: AsrMessage[] = []
    const socket = new WebSocket(ASR_URL)
    socket.binaryType = 'arraybuffer'
    const timer = setTimeout(() => {
      socket.close()
      reject(new Error(`the transcription did not answer within ${TIMEOUT_MS / 1000} s`))
    }, TIMEOUT_MS)
    const finish = () => {
      clearTimeout(timer)
      resolve({ text: finalText(messages), ms: Date.now() - started, messages })
    }

    socket.onopen = () =>
      socket.send(
        JSON.stringify({
          authorization: { accessToken: `Bearer ${key}` },
          audioEncoding: 'PCM_24KHZ',
          model: ASR_MODEL,
          mode: 'ENDPOINTING',
          partialMode: 'CUMULATIVE',
          emitAudioProgress: false,
          languageBias: [language],
          keywords: keywords.slice(0, 50),
        }),
      )
    socket.onmessage = (event) => {
      if (typeof event.data !== 'string') return
      const message = JSON.parse(event.data) as AsrMessage
      messages.push(message)
      if (message.type === 'error') {
        clearTimeout(timer)
        socket.close()
        reject(new Error(`transcription error: ${message.message ?? 'unknown'}`))
        return
      }
      // The handshake is acknowledged: send the whole answer, then end.
      if (!message.type && message.sessionId) {
        for (let i = 0; i < pcm.length; i += FRAME_BYTES) socket.send(pcm.slice(i, i + FRAME_BYTES))
        socket.send(JSON.stringify({ type: 'endStream' }))
      }
    }
    socket.onerror = () => {
      clearTimeout(timer)
      reject(new Error('the transcription is unreachable'))
    }
    socket.onclose = finish
  })
}
