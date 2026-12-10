import { test } from 'node:test'
import assert from 'node:assert/strict'
import { waitForTextFont } from '../static/font'

const settle = () => new Promise((resolve) => setImmediate(resolve))

// Follows a promise without awaiting it, to see whether it has settled yet.
function follow(promise: Promise<void>) {
  const state = { done: false }
  void promise.then(() => {
    state.done = true
  })
  return state
}

test('the first render waits for the text font Bitbucket uses', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const asked: string[] = []
  let arrive = () => {}
  const fonts = {
    load: (font: string) => {
      asked.push(font)
      return new Promise<FontFace[]>((resolve) => {
        arrive = () => resolve([])
      })
    },
  }
  const ready = follow(waitForTextFont(fonts, 1000))
  await settle()
  assert.equal(ready.done, false)
  arrive()
  await settle()
  assert.equal(ready.done, true)
  assert.match(asked[0] ?? '', /"Atlassian Sans"/)
})

test('a font that never arrives holds the first render one second at most', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const ready = follow(waitForTextFont({ load: () => new Promise<FontFace[]>(() => {}) }, 1000))
  t.mock.timers.tick(999)
  await settle()
  assert.equal(ready.done, false)
  t.mock.timers.tick(1)
  await settle()
  assert.equal(ready.done, true)
})

test('a font that fails to load does not hold the first render', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const ready = follow(waitForTextFont({ load: () => Promise.reject(new Error('offline')) }, 1000))
  await settle()
  assert.equal(ready.done, true)
})
