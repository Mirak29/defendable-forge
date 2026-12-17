// Reading a unified diff: which files changed, and which lines of the new
// file each change touches. Line numbers are those of the new file, so a
// question or a summary can point at "file, line" in the pull request.
import type { ChangedFile } from './types'

const HUNK = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/

type Step =
  | { kind: 'file'; file: string }
  | { kind: 'added' | 'kept'; file: string; line: number; text: string }
  | { kind: 'removed'; file: string; text: string }

function* walk(diff: string): Generator<Step> {
  let previous: string | null = null
  let file: string | null = null
  let line = 0
  for (const raw of diff.split('\n')) {
    if (raw.startsWith('diff --git ')) {
      previous = null
      file = null
      continue
    }
    if (!file && raw.startsWith('--- a/')) {
      previous = raw.slice(6).trim()
      continue
    }
    if (!file && raw.startsWith('+++ ')) {
      const path = raw.slice(4).trim()
      file = path === '/dev/null' ? previous : path.replace(/^b\//, '')
      if (file) yield { kind: 'file', file }
      continue
    }
    if (!file) continue
    const hunk = raw.match(HUNK)
    if (hunk) {
      line = Number(hunk[1])
      continue
    }
    if (raw.startsWith('+')) yield { kind: 'added', file, line: line++, text: raw.slice(1) }
    else if (raw.startsWith('-')) yield { kind: 'removed', file, text: raw.slice(1) }
    else if (raw.startsWith(' ')) yield { kind: 'kept', file, line: line++, text: raw.slice(1) }
  }
}

/** Each changed file with the new-file line numbers of its added lines. */
export function changedFiles(diff: string): ChangedFile[] {
  const files: ChangedFile[] = []
  for (const step of walk(diff)) {
    if (step.kind === 'file') files.push({ file: step.file, lines: [] })
    if (step.kind === 'added') files.at(-1)?.lines.push(step.line)
  }
  return files
}

/** The diff rewritten for the model: one heading per file, numbered lines. */
export function numberDiff(diff: string): string {
  const out: string[] = []
  for (const step of walk(diff)) {
    if (step.kind === 'file') out.push(`### ${step.file}`)
    if (step.kind === 'added') out.push(`${step.line} +${step.text}`)
    if (step.kind === 'kept') out.push(`${step.line}  ${step.text}`)
    if (step.kind === 'removed') out.push(`- ${step.text}`)
  }
  return out.join('\n')
}
