// The technical words of a pull request, as a developer says them out loud:
// "withRetry" is said "with retry", "processedEvents" "processed events".
// They help the speech recognition hear the right words, and help Claude
// correct the transcript.

export const MAX_TERMS = 40

// Words of the code that are never worth hearing better.
const SKIP = new Set(
  'export import from async await function const let var return new this that with type interface class extends implements public private static void null undefined true false string number boolean promise await then catch throw else case break continue default delete typeof instanceof while for of in if do try finally yield get set and the to of a an is are be it on at by or as fn'.split(
    ' ',
  ),
)

/** Splits an identifier into spoken words: "requestShipping" → "request shipping". */
const spoken = (identifier: string) =>
  identifier
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .toLowerCase()
    .trim()

/** Spoken terms from the added lines of the diff and from the title, most frequent first. */
export function vocabularyOf(diff: string, title: string): string[] {
  const counts = new Map<string, number>()
  const add = (term: string) => {
    if (term.length < 4 || SKIP.has(term)) return
    counts.set(term, (counts.get(term) ?? 0) + 1)
  }
  const added = diff
    .split('\n')
    .filter((l) => l.startsWith('+') && !l.startsWith('+++'))
    .join('\n')
  for (const identifier of `${added}\n${title}`.match(/[A-Za-z][A-Za-z0-9_]{2,}/g) ?? []) {
    const phrase = spoken(identifier)
    const words = phrase.split(' ')
    // The whole phrase ("request shipping"), and each word that stands alone ("retry").
    if (words.length > 1 && words.every((w) => !SKIP.has(w))) add(phrase)
    for (const word of words) add(word)
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_TERMS)
    .map(([term]) => term)
}
