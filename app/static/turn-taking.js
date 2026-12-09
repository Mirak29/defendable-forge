// When does the developer's spoken answer end? After a silence long enough
// for a natural pause to pass, once the answer has a few words. The value
// is kept in one place so the panel and its tests agree.

export const SILENCE_MS = 2500
export const MIN_WORDS = 3

const words = (text) => String(text).trim().split(/\s+/).filter(Boolean).length

export function endOfAnswer({ text, lastSpeechAt, now }) {
  return words(text) >= MIN_WORDS && now - lastSpeechAt >= SILENCE_MS
}
