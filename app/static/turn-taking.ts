// When to ask whether the developer's spoken answer is over.
// A short pause after a few words: ask the model ("check"), which can say
// they are still thinking. Ending on a hesitation ("um", "because", "euh",
// "donc") calls for a longer pause first. Once the model said "still
// thinking", a long silence closes the answer anyway ("final").

export const PAUSE_MS = 1300
export const HESITATION_PAUSE_MS = 3500
export const MAX_WAIT_MS = 8000
export const MIN_WORDS = 3

const HESITATIONS =
  /\b(um+|uh+|erm|hmm+|so|and|but|because|like|then|if|when|which|that|euh+|heu+|bah|ben|donc|et|mais|parce que|alors|du coup|en fait|si|quand|qui|que)$/i

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length

export type Pause = {
  text: string
  lastSpeechAt: number
  now: number
  /** when the model said "still thinking"; null when it did not */
  waitingSince?: number | null
}

/** An answer taken up again after a pause: the new words follow those already there. */
export const joinAnswer = (before: string, after: string) => `${before.trim()} ${after.trim()}`.trim()

/** 'check' (ask the model), 'final' (the answer is over) or null (keep listening). */
export function pauseToCheck({ text, lastSpeechAt, now, waitingSince = null }: Pause): 'check' | 'final' | null {
  if (words(text) < MIN_WORDS) return null
  if (waitingSince !== null) return now - waitingSince >= MAX_WAIT_MS ? 'final' : null
  const needed = HESITATIONS.test(text.trim().replace(/[.,!?…]+$/, '')) ? HESITATION_PAUSE_MS : PAUSE_MS
  return now - lastSpeechAt >= needed ? 'check' : null
}
