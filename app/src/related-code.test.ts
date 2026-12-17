import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gatherRelated, relativeImports, MAX_RELATED_CHARS, MAX_RELATED_FILES } from './related-code'

const base = '/2.0/repositories/ws/repo'
const listing = (...paths: string[]) => JSON.stringify({ values: paths.map((path) => ({ type: 'commit_file', path })) })

// A fake Bitbucket at commit "head": answers known paths, 404 for the rest.
function fakeBitbucket(pages: Record<string, string>) {
  const calls: string[] = []
  const get = async (path: string) => {
    calls.push(path)
    const page = pages[path]
    return page === undefined ? { status: 404, text: '' } : { status: 200, text: page }
  }
  return { get, calls }
}

const webhook = `import { getOrder } from '../orders/store.ts'
import { requestShipping } from '../fulfillment/client'
import { withRetry } from './retry.ts'
import { test } from 'node:test'
`

const repo = {
  [`${base}/src/head/src/payments/webhook.ts`]: webhook,
  [`${base}/src/head/src/payments/?pagelen=100`]: listing('src/payments/webhook.ts', 'src/payments/retry.ts', 'src/payments/webhook.test.ts', 'src/payments/notes.md'),
  [`${base}/src/head/src/payments/webhook.test.ts`]: "import { handlePaymentEvent } from './webhook.ts'\n",
  [`${base}/src/head/src/orders/?pagelen=100`]: listing('src/orders/store.ts', 'src/orders/money.ts'),
  [`${base}/src/head/src/orders/store.ts`]: 'export function getOrder() {}',
  [`${base}/src/head/src/fulfillment/?pagelen=100`]: listing('src/fulfillment/client.ts'),
  [`${base}/src/head/src/fulfillment/client.ts`]: '// It can be slow and fails with a 503 during deployments.',
}

test('reads the local imports, with or without extension, but not packages', () => {
  assert.deepEqual(relativeImports(webhook), ['../orders/store.ts', '../fulfillment/client', './retry.ts'])
  assert.deepEqual(relativeImports("const a = require('./a')\nexport * from \"../b\"\nawait import('./c.js')"), ['./a', '../b', './c.js'])
})

test('finds the code the change relies on and the code next to it that relies on the change', async () => {
  const { get } = fakeBitbucket(repo)
  const related = await gatherRelated(get, base, 'head', ['src/payments/webhook.ts', 'src/payments/retry.ts'])
  assert.deepEqual(
    related.map((r) => [r.path, r.why]),
    [
      ['src/orders/store.ts', 'imported by src/payments/webhook.ts'],
      ['src/fulfillment/client.ts', 'imported by src/payments/webhook.ts'],
      ['src/payments/webhook.test.ts', 'imports src/payments/webhook.ts'],
    ],
  )
  assert.match(related[1]?.text ?? '', /fails with a 503/)
})

test('keeps a few files, each cut to a readable size', async () => {
  const many = Array.from({ length: MAX_RELATED_FILES + 3 }, (_, i) => `src/lib/m${i}.ts`)
  const pages: Record<string, string> = {
    [`${base}/src/head/src/app.ts`]: many.map((path) => `import './${path.slice(4)}'`).join('\n'),
    [`${base}/src/head/src/?pagelen=100`]: listing('src/app.ts'),
    [`${base}/src/head/src/lib/?pagelen=100`]: listing(...many),
  }
  for (const path of many) pages[`${base}/src/head/${path}`] = 'x'.repeat(MAX_RELATED_CHARS + 10)
  const related = await gatherRelated(fakeBitbucket(pages).get, base, 'head', ['src/app.ts'])
  assert.equal(related.length, MAX_RELATED_FILES)
  assert.ok(related.every((r) => r.text.length === MAX_RELATED_CHARS))
})

test('a repository it cannot read gives no related code, not an error', async () => {
  const failing = async () => {
    throw new Error('network')
  }
  assert.deepEqual(await gatherRelated(failing, base, 'head', ['src/payments/webhook.ts']), [])
  assert.deepEqual(await gatherRelated(fakeBitbucket({}).get, base, 'head', ['src/payments/webhook.ts']), [])
})

test('large changes impose a hard read budget, even across directories', async () => {
  const { get, calls } = fakeBitbucket({})
  const changed = Array.from({length:100}, (_,i) => 'dir' + i + '/file.ts')
  await gatherRelated(get, base, 'head', changed)
  assert.ok(calls.length <= 24, String(calls.length))
})
