// The code around a pull request that the diff does not show, so questions
// can tie the change to the existing code:
// - the local modules a changed file imports: what the change relies on;
// - the files next to a changed file that import it: what the change affects.
// Only JavaScript and TypeScript relative imports are followed. Reading is
// best effort: whatever cannot be read is left out, and it never fails the
// conversation.
import type { Get } from './pr-context'

export const MAX_RELATED_FILES = 6
export const MAX_RELATED_CHARS = 6000
/** How many files next to the changed ones are opened to look for importers. */
const MAX_NEIGHBOURS_READ = 10
const CODE = /\.(ts|tsx|js|jsx|mjs|cjs)$/
/** What an import without extension may point at. */
const EXTENSIONS = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs']
/** `from './x'`, `import './x'`, `import('./x')`, `require('./x')`: specifiers starting with ./ or ../ */
const IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g

export type RelatedFile = { path: string; why: string; text: string }

const encPath = (path: string) => path.split('/').map(encodeURIComponent).join('/')
/** "src/payments/webhook.ts" → "src/payments/"; a file at the root → "". */
const dirOf = (path: string) => path.slice(0, path.lastIndexOf('/') + 1)

/** The relative module specifiers a source file imports. */
export function relativeImports(source: string): string[] {
  return [...source.matchAll(IMPORT)].map((match) => match[1] ?? '').filter(Boolean)
}

/** Joins a folder and a relative specifier; null when it climbs out of the repository. */
function join(dir: string, spec: string): string | null {
  const parts = dir.split('/').filter(Boolean)
  for (const part of spec.split('/')) {
    if (part === '..') {
      if (parts.pop() === undefined) return null
    } else if (part && part !== '.') {
      parts.push(part)
    }
  }
  return parts.join('/')
}

/** Reads files and folders of the repository at one commit, each at most once. */
function repository(get: Get, base: string, ref: string) {
  const files = new Map<string, Promise<string | null>>()
  const folders = new Map<string, Promise<string[]>>()

  const read = (path: string) => {
    if (!files.has(path)) {
      files.set(path, get(`${base}/src/${ref}/${encPath(path)}`).then((res) => (res.status === 200 ? res.text : null)))
    }
    return files.get(path) as Promise<string | null>
  }

  const list = (dir: string) => {
    if (!folders.has(dir)) {
      const listing = get(`${base}/src/${ref}/${encPath(dir)}?pagelen=100`).then((res) => {
        if (res.status !== 200) return []
        const values = (JSON.parse(res.text) as { values?: { type: string; path: string }[] }).values ?? []
        return values.filter((v) => v.type === 'commit_file').map((v) => v.path)
      })
      folders.set(dir, listing)
    }
    return folders.get(dir) as Promise<string[]>
  }

  /** The file an import of `from` points at, if it exists. */
  const resolve = async (from: string, spec: string) => {
    const target = join(dirOf(from), spec)
    if (target === null) return null
    const present = await list(dirOf(target))
    return EXTENSIONS.map((ext) => target + ext).find((path) => present.includes(path)) ?? null
  }

  /** The files a source file imports, resolved. */
  const importsOf = async (path: string) => {
    const source = await read(path)
    if (!source) return []
    const targets = await Promise.all(relativeImports(source).slice(0, 12).map((spec) => resolve(path, spec)))
    return targets.filter((target): target is string => target !== null)
  }

  return { read, list, importsOf }
}

type Repository = ReturnType<typeof repository>
/** Linked file → why it is linked, in the order found. */
type Found = Map<string, string>

/** What the change relies on: the modules the changed files import. */
async function addImported(repo: Repository, changed: Set<string>, found: Found) {
  for (const path of [...changed].filter((p) => CODE.test(p)).slice(0, 6)) {
    for (const target of await repo.importsOf(path)) {
      if (!changed.has(target) && !found.has(target)) found.set(target, `imported by ${path}`)
    }
  }
}

/** What the change affects: files in the same folders that import a changed file. */
async function addImporters(repo: Repository, changed: Set<string>, found: Found) {
  const folders = await Promise.all([...new Set([...changed].map(dirOf))].slice(0, 6).map(repo.list))
  const neighbours = folders
    .flat()
    .filter((p) => CODE.test(p) && !changed.has(p) && !found.has(p))
    .slice(0, MAX_NEIGHBOURS_READ)
  for (const path of neighbours) {
    const target = (await repo.importsOf(path)).find((t) => changed.has(t))
    if (target) found.set(path, `imports ${target}`)
  }
}

async function gather(get: Get, base: string, ref: string, changed: string[]): Promise<RelatedFile[]> {
  // Reserve six reads for the selected files. Bound exploration even when
  // a PR touches many folders or an individual module has many imports.
  let remaining = 24 - MAX_RELATED_FILES
  const repo = repository(async path => {
    if (remaining <= 0) return { status: 404, text: '' }
    remaining--
    return get(path)
  }, base, ref)
  const isChanged = new Set(changed)
  const found: Found = new Map()
  await addImported(repo, isChanged, found)
  await addImporters(repo, isChanged, found)

  remaining += MAX_RELATED_FILES
  const picked = [...found].slice(0, MAX_RELATED_FILES)
  const texts = await Promise.all(picked.map(([path]) => repo.read(path)))
  return picked.flatMap(([path, why], i) => {
    const text = texts[i]
    return text ? [{ path, why, text: text.slice(0, MAX_RELATED_CHARS) }] : []
  })
}

/** The existing code linked to the changed files, read at commit `ref`. */
export async function gatherRelated(get: Get, base: string, ref: string, changed: string[]): Promise<RelatedFile[]> {
  try {
    return await gather(get, base, ref, changed)
  } catch {
    return []
  }
}
