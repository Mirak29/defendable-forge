import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { readAssetPart, CHUNK_BYTES } from './assets.js'

async function rootWith(relative, bytes) {
  const root = await mkdtemp(path.join(tmpdir(), 'assets-'))
  await mkdir(path.dirname(path.join(root, relative)), { recursive: true })
  await writeFile(path.join(root, relative), bytes)
  return root
}

test('a file larger than one chunk comes back whole when its parts are joined', async () => {
  const bytes = Buffer.alloc(CHUNK_BYTES * 2 + 10, 7)
  bytes[CHUNK_BYTES] = 1
  const root = await rootWith('model/whisper-tiny/config.json', bytes)
  const first = await readAssetPart('config.json', 0, root)
  const parts = [first]
  for (let part = 1; part < first.parts; part++) parts.push(await readAssetPart('config.json', part, root))
  const joined = Buffer.concat(parts.map((p) => Buffer.from(p.data, 'base64')))
  assert.equal(first.parts, 3)
  assert.deepEqual(joined, bytes)
})

test('a name outside the list is refused, so no path can be read', async () => {
  const root = await rootWith('model/whisper-tiny/config.json', Buffer.from('{}'))
  assert.deepEqual(await readAssetPart('../../manifest.yml', 0, root), { error: 'unknown asset ../../manifest.yml' })
})

test('a part past the end is refused', async () => {
  const root = await rootWith('model/whisper-tiny/config.json', Buffer.from('{}'))
  assert.deepEqual(await readAssetPart('config.json', 1, root), { error: 'part 1 out of range' })
})
