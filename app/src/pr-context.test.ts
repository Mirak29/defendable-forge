import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gatherContext, MAX_DOC_CHARS } from './pr-context'

const base = '/2.0/repositories/%7Bws%7D/%7Brepo%7D'

// A fake Bitbucket: answers known paths, 404 for the rest, records the calls.
function fakeBitbucket(pages: Record<string, string>) {
  const calls: string[] = []
  const get = async (path: string) => {
    calls.push(path)
    const page = pages[path]
    return page === undefined ? { status: 404, text: '' } : { status: 200, text: page }
  }
  return { get, calls }
}

const pr = JSON.stringify({
  title: 'Add retries',
  description: 'Makes the webhook robust.',
  source: { commit: { hash: 'abc123' } },
  destination: { commit: { hash: 'def456' } },
  links: { html: { href: 'https://bitbucket.org/ws/repo/pull-requests/1' } },
})

test('gathers title, description, commits, diff and the repository rules', async () => {
  const { get } = fakeBitbucket({
    [`${base}/pullrequests/1`]: pr,
    [`${base}/pullrequests/1/diff`]: 'diff --git a/x b/x',
    [`${base}/pullrequests/1/commits?pagelen=20`]: JSON.stringify({ values: [{ message: 'feat: retry\n' }, { message: 'fix: typo' }] }),
    [`${base}/src/def456/CONTRIBUTING.md`]: 'Money is in cents.',
    [`${base}/src/def456/docs/?max_depth=3&pagelen=50`]: JSON.stringify({
      values: [
        { type: 'commit_file', path: 'docs/adr/001-money.md' },
        { type: 'commit_file', path: 'docs/logo.png' },
      ],
    }),
    [`${base}/src/def456/docs/adr/001-money.md`]: 'Use integer cents.',
  })
  const context = await gatherContext(get, { workspaceId: '{ws}', repoUuid: '{repo}', prId: 1 })
  assert.equal(context.title, 'Add retries')
  assert.equal(context.description, 'Makes the webhook robust.')
  assert.equal(context.headCommit, 'abc123')
  assert.equal(context.url, 'https://bitbucket.org/ws/repo/pull-requests/1')
  assert.deepEqual(context.commits, ['feat: retry', 'fix: typo'])
  assert.equal(context.diff, 'diff --git a/x b/x')
  assert.deepEqual(context.docs, [
    { path: 'CONTRIBUTING.md', text: 'Money is in cents.' },
    { path: 'docs/adr/001-money.md', text: 'Use integer cents.' },
  ])
})

test('a missing document is skipped, a long one is cut', async () => {
  const { get } = fakeBitbucket({
    [`${base}/pullrequests/1`]: pr,
    [`${base}/pullrequests/1/diff`]: '',
    [`${base}/src/def456/README.md`]: 'x'.repeat(MAX_DOC_CHARS + 50),
  })
  const context = await gatherContext(get, { workspaceId: '{ws}', repoUuid: '{repo}', prId: 1 })
  assert.deepEqual(context.commits, [])
  assert.equal(context.docs.length, 1)
  assert.equal(context.docs[0]?.text.length, MAX_DOC_CHARS)
})

test('the pull request itself must be readable', async () => {
  const { get } = fakeBitbucket({})
  await assert.rejects(gatherContext(get, { workspaceId: '{ws}', repoUuid: '{repo}', prId: 1 }), /pull request: 404/)
})

test('reads the existing code linked to the changed files, at the commit of the pull request', async () => {
  const { get } = fakeBitbucket({
    [`${base}/pullrequests/1`]: pr,
    [`${base}/pullrequests/1/diff`]: 'diff --git a/src/a.ts b/src/a.ts\n+++ b/src/a.ts\n@@ -1 +1 @@\n+run()\n',
    [`${base}/src/abc123/src/a.ts`]: "import { run } from './b'\n",
    [`${base}/src/abc123/src/?pagelen=100`]: JSON.stringify({ values: [{ type: 'commit_file', path: 'src/a.ts' }, { type: 'commit_file', path: 'src/b.ts' }] }),
    [`${base}/src/abc123/src/b.ts`]: 'export const run = () => {}',
  })
  const context = await gatherContext(get, { workspaceId: '{ws}', repoUuid: '{repo}', prId: 1 })
  assert.deepEqual(context.related, [{ path: 'src/b.ts', why: 'imported by src/a.ts', text: 'export const run = () => {}' }])
})

const where = {workspaceId:'ws',repoUuid:'repo',prId:1}
test('distinguishes unavailable diffs from an empty change', async () => {
  for (const [status, code] of [[403,'access'],[429,'rate_limit'],[500,'unavailable']] as const) {
    const get = async (path: string) => path.endsWith('/diff') ? { status, text: '' } : { status: 200, text: '{}' }
    await assert.rejects(gatherContext(get, where), { code })
  }
})

test('labels a partial diff', async () => {
  const get = async (path: string) => ({ status: 200, text: path.endsWith('/diff') ? 'x'.repeat(62000) : '{}' })
  assert.equal((await gatherContext(get, where)).partial, true)
})
