// Everything the interviewer reads about one pull request, from Bitbucket:
// what the author says it does (title, description, commits), what it does
// (the diff), the team's own rules (README, CONTRIBUTING, docs/*.md), and the
// existing code the change relies on or affects (related-code.ts).
// `get(path)` performs one GET on the Bitbucket REST API; it is injected so
// this module needs no network to test.
import { changedFiles } from './diff'
import { gatherRelated } from './related-code'
import { Problem, type PrContext } from './types'

export const MAX_DOC_CHARS = 6000
export const MAX_DIFF_CHARS = 60000
const MAX_DOCS_IN_FOLDER = 5
const ROOT_DOCS = ['README.md', 'CONTRIBUTING.md']

export type Get = (path: string) => Promise<{ status: number; text: string }>

type PullRequest = {
  title?: string
  description?: string
  source?: { commit?: { hash?: string } }
  destination?: { commit?: { hash?: string } }
  links?: { html?: { href?: string } }
}
type Listing<T> = { values?: T[] }

export function requireReadable(status: number) {
  if (status === 401 || status === 403) throw new Problem('access')
  if (status === 429) throw new Problem('rate_limit')
  if (status !== 200) throw new Problem('unavailable')
}

const enc = encodeURIComponent
const encPath = (path: string) => path.split('/').map(enc).join('/')

const values = <T>(listing: Listing<T> | null) => listing?.values ?? []

/** What the pull request says about itself; Bitbucket may leave any of it out. */
const about = (pr: PullRequest) => ({
  title: pr.title ?? '',
  description: pr.description ?? '',
  headCommit: pr.source?.commit?.hash ?? null,
  url: pr.links?.html?.href ?? null,
})

async function json<T>(get: Get, path: string): Promise<T | null> {
  const res = await get(path)
  return res.status === 200 ? (JSON.parse(res.text) as T) : null
}

async function doc(get: Get, base: string, ref: string, path: string) {
  const res = await get(`${base}/src/${ref}/${encPath(path)}`)
  return res.status === 200 && res.text.trim() ? { path, text: res.text.slice(0, MAX_DOC_CHARS) } : null
}

export async function gatherContext(
  get: Get,
  { workspaceId, repoUuid, prId }: { workspaceId: string; repoUuid: string; prId: number },
): Promise<PrContext> {
  const base = `/2.0/repositories/${enc(workspaceId)}/${enc(repoUuid)}`
  const prRes = await get(`${base}/pullrequests/${enc(prId)}`)
  if (prRes.status !== 200) throw new Error(`could not read the pull request: ${prRes.status}`)
  const pr = JSON.parse(prRes.text) as PullRequest
  const ref = enc(pr.destination?.commit?.hash ?? '')

  const [diffRes, commits, folder] = await Promise.all([
    get(`${base}/pullrequests/${enc(prId)}/diff`),
    json<Listing<{ message: string }>>(get, `${base}/pullrequests/${enc(prId)}/commits?pagelen=20`),
    json<Listing<{ type: string; path: string }>>(get, `${base}/src/${ref}/docs/?max_depth=3&pagelen=50`),
  ])
  requireReadable(diffRes.status)
  const partial = diffRes.text.length > MAX_DIFF_CHARS
  const diff = diffRes.text.slice(0, MAX_DIFF_CHARS)
  const [docs, related] = await Promise.all([readDocs(get, base, ref, folder), readRelated(get, base, pr, diff)])
  return { ...about(pr), partial, commits: values(commits).map((c) => c.message.trim()), diff, docs, related }
}

/** The root docs and a few Markdown files of docs/, skipping those that cannot be read. */
async function readDocs(get: Get, base: string, ref: string, folder: Listing<{ type: string; path: string }> | null) {
  const folderDocs = values(folder)
    .filter((v) => v.type === 'commit_file' && v.path.endsWith('.md'))
    .slice(0, MAX_DOCS_IN_FOLDER)
    .map((v) => v.path)
  const docs = await Promise.all([...ROOT_DOCS, ...folderDocs].map((path) => doc(get, base, ref, path)))
  return docs.filter((d): d is { path: string; text: string } => d !== null)
}

/** The existing code linked to the change, read as the pull request leaves it: at its own commit. */
function readRelated(get: Get, base: string, pr: PullRequest, diff: string) {
  const head = pr.source?.commit?.hash
  return head ? gatherRelated(get, base, enc(head), changedFiles(diff).map((f) => f.file)) : Promise.resolve([])
}
