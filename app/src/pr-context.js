// Everything the interviewer reads about one pull request, from Bitbucket:
// what the author says it does (title, description, commits), what it does
// (the diff), and the team's own rules (README, CONTRIBUTING, docs/*.md).
// `get(path)` performs one GET on the Bitbucket REST API and resolves to
// { status, text }; it is injected so this module needs no network to test.

export const MAX_DOC_CHARS = 6000
export const MAX_DIFF_CHARS = 60000
const MAX_DOCS_IN_FOLDER = 5
const ROOT_DOCS = ['README.md', 'CONTRIBUTING.md']

const enc = encodeURIComponent
const encPath = (path) => path.split('/').map(enc).join('/')

async function json(get, path) {
  const res = await get(path)
  return res.status === 200 ? JSON.parse(res.text) : null
}

async function doc(get, base, ref, path) {
  const res = await get(`${base}/src/${ref}/${encPath(path)}`)
  return res.status === 200 && res.text.trim() ? { path, text: res.text.slice(0, MAX_DOC_CHARS) } : null
}

export async function gatherContext(get, { workspaceId, repoUuid, prId }) {
  const base = `/2.0/repositories/${enc(workspaceId)}/${enc(repoUuid)}`
  const prRes = await get(`${base}/pullrequests/${enc(prId)}`)
  if (prRes.status !== 200) throw new Error(`could not read the pull request: ${prRes.status}`)
  const pr = JSON.parse(prRes.text)
  const ref = enc(pr.destination?.commit?.hash ?? '')

  const [diffRes, commits, folder] = await Promise.all([
    get(`${base}/pullrequests/${enc(prId)}/diff`),
    json(get, `${base}/pullrequests/${enc(prId)}/commits?pagelen=20`),
    json(get, `${base}/src/${ref}/docs/?max_depth=3&pagelen=50`),
  ])
  const folderDocs = (folder?.values ?? [])
    .filter((v) => v.type === 'commit_file' && v.path.endsWith('.md'))
    .slice(0, MAX_DOCS_IN_FOLDER)
    .map((v) => v.path)
  const docs = await Promise.all([...ROOT_DOCS, ...folderDocs].map((path) => doc(get, base, ref, path)))

  return {
    title: pr.title ?? '',
    description: pr.description ?? '',
    headCommit: pr.source?.commit?.hash ?? null,
    commits: (commits?.values ?? []).map((c) => c.message.trim()),
    diff: diffRes.status === 200 ? diffRes.text.slice(0, MAX_DIFF_CHARS) : '',
    docs: docs.filter(Boolean),
  }
}
