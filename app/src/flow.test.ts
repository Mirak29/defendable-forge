// Exercise the production client/controller and Forge resolvers in one Node test
// process. Only replace the SDK boundary. No credentials, network or paid calls.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Interview } from '../static/interview'

import { handlers, db, deniedPRs, fixtureContext, ttlSeconds, results, setHead, setBeforeMove } from '../dev/fixture'

function client(accountId = 'author', drafts = new Map<string, string>(), uuid = 'repo', id = 7) {
  const context = { accountId, workspaceId: 'ws', extension: { repository: { uuid }, pullRequest: { id } } }
  return new Interview({
    ask: (name, payload) => handlers.get(name)!({ context, payload }),
    drafts,
    canListen: true,
    speak: async () => assert.fail('unexpected speech'),
    askForMicrophone: async () => assert.fail('unexpected microphone'),
    stopSpeaking: () => {},
    listen: () => assert.fail('unexpected listening'),
  })
}

async function send(panel: Interview, answer = 'It is not safe') {
  panel.type(answer)
  await panel.send()
  await new Promise(resolve => setImmediate(resolve))
}

test('typed interview to reviewer panel and back, including refresh, withdrawal, push and reset', async () => {
  db.clear()
  const author = client()
  const reviewer = client('reviewer')
  await author.load()
  await author.start(true)
  assert.equal(author.state.session?.typed, true)
  assert.deepEqual(author.state.session?.location, { file: 'main.ts', line: 1 })
  assert.equal(JSON.stringify(author.state.session).includes('Question 2?'), false)
  await send(author)
  await author.load()
  await send(author)
  await send(author)
  assert.equal(author.state.session?.status, 'done')
  assert.equal(author.state.session?.location, undefined)
  await reviewer.load()
  assert.equal(reviewer.state.review?.badge, null)
  await author.share(true)
  await reviewer.refreshReview()
  assert.match(reviewer.state.review!.badge!.message, /topic 1/)
  assert.doesNotMatch(JSON.stringify(reviewer.state), /private|safe/)
  await author.share(false)
  await reviewer.refreshReview()
  assert.equal(reviewer.state.review?.badge, null)
  await author.share(true)
  setHead('another')
  await reviewer.refreshReview()
  assert.equal(reviewer.state.review?.badge, null)
  await author.load()
  assert.equal(author.state.session?.outdated, true)
  assert.equal(author.state.session?.badge, null)
  await author.startOver()
  assert.equal(db.size, 0)
})

async function opened() {
  db.clear()
  const author = client()
  await author.start(true)
  return author
}

test('late model calls cannot resurrect an erased interview', async () => {
  const panel = await opened()
  const other = client()
  await other.load()
  function deferred() {
    let resolve!: () => void
    const promise = new Promise<void>(done => { resolve = done })
    return { resolve, promise }
  }
  const started = deferred()
  const finish = deferred()
  setBeforeMove(() => { started.resolve(); return finish.promise })
  const late = send(panel)
  await started.promise
  await other.startOver()
  finish.resolve()
  await late
  setBeforeMove(async () => {})
  assert.equal(db.size, 0)
})

test('concurrent tabs never move an unsent draft onto another question', async () => {
  const panel = await opened()
  const other = client()
  await other.load()
  await send(panel)
  await send(other, 'older draft')
  assert.equal(other.state.draft, '')
  assert.equal(other.state.displaced, 'older draft')
  assert.equal(other.state.session?.asked, 2)
})

test('stale tabs cannot erase a replacement session', async () => {
  const panel = await opened()
  const other = client()
  await other.load()
  await panel.startOver()
  await panel.start(true)
  await other.startOver()
  await panel.load()
  assert.equal(panel.state.session?.status, 'asking')
})

test('long input is recoverable and typed wording survives every model call', async () => {
  const author = await opened()
  const session = author.state.session!
  const context = { accountId: 'author', workspaceId: 'ws', extension: { repository: { uuid: 'repo' }, pullRequest: { id: 7 } } }
  const payload = { id: session.id, turns: 1, text: 'x'.repeat(4100), final: true }
  assert.deepEqual(await handlers.get('session:think')!({context, payload}), { problem: 'too_long' })
  await send(author, 'x'.repeat(4100))
  assert.equal(author.state.draft.length, 4100)
  assert.equal(author.state.session?.asked, 1)
  await send(author)
  await send(author)
  await send(author)
  assert.equal(author.state.session?.turns[1]?.text, 'It is not safe')
  assert.equal(author.state.session?.summary?.items[0]?.quote, '')
})

test('a draft belongs to a single session and turn and survives reload', async () => {
  const draft = new Map<string, string>()
  const panel = client('author', draft)
  db.clear()
  await panel.start(true)
  panel.type('my unsent draft')
  const fresh = client('author', draft)
  await fresh.load()
  assert.equal(fresh.state.draft, 'my unsent draft')
  await fresh.send()
  await fresh.load()
  assert.equal(fresh.state.draft, '')
  assert.equal(draft.size, 0)
})

test('an explicit contradiction triggers a follow-up even for a final answer, once only', async () => {
  const panel = await opened()
  const previous = results.next_move
  results.next_move = { assessment: 'contradiction', decision: 'next', text: 'Which statement returns first?' }
  try {
    await send(panel)
    assert.equal(panel.state.session?.asked, 1)
    assert.equal(panel.state.session?.followUp, true)
    assert.deepEqual(panel.state.session?.location, { file: 'main.ts', line: 1 })
    assert.equal(panel.state.session?.turns.at(-1)?.text, 'Which statement returns first?')
    await send(panel)
    assert.equal(panel.state.session?.asked, 2)
    assert.equal(panel.state.session?.followUp, false)
  } finally {
    results.next_move = previous
  }
})

test('a reviewer cannot start or publish as the author', async () => {
  const author = await opened()
  const visitor = client('reviewer')
  await visitor.start(true)
  assert.equal(visitor.state.failure?.code, 'not_in_pr')
  await visitor.share(true)
  assert.equal(visitor.state.session, null)
  await author.load()
  assert.equal(author.state.session?.shared, false)
})

test('an outdated interview cannot resume even when another tab is still open', async () => {
  const author = await opened()
  setHead('next-commit')
  await send(author)
  assert.equal(author.state.failure?.code, 'outdated')
  assert.equal(author.state.session?.asked, 1)
})

test('preview is author-only and reuses a plan without opening a session', async () => {
  db.clear()
  const author = client()
  await author.preview()
  assert.equal(author.state.preview?.question, 'Question 1?')
  assert.equal(author.state.session, null)
  const visitor = client('reviewer')
  await visitor.preview()
  assert.equal(visitor.state.preview, undefined)
  const original = results.plan_questions
  try {
    results.plan_questions = {}
    await author.start(true)
    assert.equal(author.getState().session?.turns[0]?.text, 'Question 1?')
  } finally { results.plan_questions = original }
})

test('finish early only summarizes answered topics', async () => {
  const panel = await opened()
  await send(panel)
  await panel.action('finish')
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(panel.state.session?.summary?.items.map(i => i.questionId), ['q1'])
})

test('hints are local and skipped topics never appear in the summary', async () => {
  const panel = await opened()
  assert.ok(panel.state.session?.hint)
  const stale = client()
  await stale.load()
  await panel.action('skip')
  await send(stale)
  assert.equal(stale.state.failure?.code, 'conflict')
  await send(panel)
  await panel.action('skip')
  await new Promise(resolve => setImmediate(resolve))
  assert.deepEqual(panel.state.session?.summary?.items.map(i => i.questionId), ['q2'])
})

test('skipping every topic is allowed without producing a badge', async () => {
  const panel = await opened()
  for (let i = 0; i < 3; i++) await panel.action('skip')
  assert.equal(panel.state.session?.status, 'done')
  assert.equal(panel.state.session?.badge, null)
})

test('private feedback persists, contested notes are excluded, and restoring is explicit', async () => {
  const panel = await opened()
  await send(panel)
  await panel.action('finish')
  await new Promise(resolve => setImmediate(resolve))
  await panel.feedback({ useful: true })
  await panel.feedback({ questionId: 'q1', disputed: true })
  await panel.load()
  assert.equal(panel.state.session?.summary?.useful, true)
  assert.equal(panel.state.session?.summary?.items[0]?.disputed, true)
  assert.equal(panel.state.session?.badge, null)
  await panel.feedback({ questionId: 'q1', disputed: false })
  assert.ok(panel.getState().session?.badge)
  await panel.share(true)
  await panel.feedback({ questionId: 'q1', disputed: true })
  assert.equal(panel.state.failure?.code, 'conflict')
})

test('a second tab cannot publish a different set of topics than its preview', async () => {
  const author = await opened()
  for (let i=0; i<3; i++) await send(author)
  const other = client()
  await other.load()
  await author.feedback({questionId:'q3', disputed:true})
  await other.share(true)
  const reviewer = client('reviewer')
  await reviewer.load()
  assert.equal(reviewer.state.review?.badge, null)
  await author.share(true)
  await reviewer.refreshReview()
  const message = reviewer.getState().review?.badge?.message ?? ''
  assert.match(message, /Topics explored/)
  assert.doesNotMatch(message, /topic 2|topic 3|Worth a look|private|recheck|README|5 seconds|not discussed/)
})

test('help remains a private learning note even when the summary model labels it clear', async () => {
  const panel = await opened()
  const move = results.next_move
  const summary = results.write_summary
  try {
    results.next_move = { decision: 'next', assessment: 'unsure', evidence: 'This call is awaited.' }
    results.write_summary = { overall: 'Wrong verdict', items: [{questionId:'q1', status:'clear', note:'Read the await.'}] }
    await send(panel, 'I am not sure. Can you explain?')
    await panel.action('finish')
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(panel.state.session?.badge, null)
    assert.equal(panel.state.session?.summary?.items[0]?.note, 'Read the await.')
  } finally {
    results.next_move = move
    results.write_summary = summary
  }
})

test('while the preview is pending the start button reuses the same analysis', async () => {
  db.clear()
  const panel = client()
  await panel.load()
  const pending = panel.preview()
  assert.equal(panel.state.previewing, true)
  await Promise.all([pending, panel.start(true)])
  assert.equal(panel.state.previewing, false)
  assert.equal(panel.state.session?.turns[0]?.text, 'Question 1?')
})

async function reflect() {
  const panel = await opened()
  for (let i = 0; i < 3; i++) await send(panel)
  return panel
}

test('private preview contains only approved concepts, excludes help and unclassified topics', async () => {
  const panel = await reflect()
  assert.deepEqual(panel.state.session?.signals, [{ concept: 'timeouts', outcome: 'open' }])
  assert.equal([...db.keys()].some(k => k.startsWith('learning:')), false)
  await panel.feedback({questionId:'q1', disputed:true})
  assert.deepEqual(panel.state.session?.signals, [])
})

const rows = () => [...db].filter(([key]) => key.startsWith('learning:'))
test('consent writes one minimal contribution, survives reload, withdrawal and reset purge it', async () => {
  const panel = await reflect()
  await panel.share(true)
  assert.equal(rows().length, 0)
  await panel.contribute({ timeouts:'talk' })
  assert.equal(rows().length, 1)
  assert.doesNotMatch(JSON.stringify(rows()), /private|main.ts|README|author|abcdef01|q1|topic 1|reviewer/)
  await panel.load()
  assert.equal(panel.state.session?.contribution?.requests.timeouts, 'talk')
  await panel.contribute(null)
  assert.equal(rows().length, 0)
  assert.equal(panel.state.session?.shared, true)
  await panel.contribute({})
  await panel.startOver()
  assert.equal(rows().length, 0)
})
test('a disputed result revokes the contribution and a stale tab cannot re-add it', async () => {
  const panel = await reflect()
  await panel.contribute({})
  const other = client()
  await other.load()
  await panel.feedback({ questionId: 'q1', disputed: true })
  await other.contribute({})
  assert.equal(rows().length, 0)
})
test('untrusted requests cannot add categories or free text', async () => {
  const panel = await reflect()
  await panel.contribute({ logging:'doc' })
  assert.equal(rows().length, 0)
})

test('twelve end-to-end opt-ins from six authors cross the threshold, then withdrawal hides the result', async () => {
  db.clear()
  const read = () => handlers.get('team:get')!({context:{accountId:'reader', workspaceId:'ws', extension:{ repository:{uuid:'team'} }}})
  for (let id = 1; id <= 12; id++) {
    const author = client('member-' + id%6, new Map(), 'team', id)
    await author.start(true)
    for (let n=0; n<3; n++) await send(author)
    await author.contribute({timeouts:'doc'})
    if (id < 12) assert.deepEqual((await read()).insights, [])
    else {
      assert.deepEqual((await read()).insights, [{concept:'timeouts',kind:'open',period:30,request:'doc'}])
      await author.contribute(null)
      assert.deepEqual((await read()).insights, [])
    }
  }
})

test('the private session has only a revocation pointer, expired requests disappear on reload', async () => {
  const panel = await reflect()
  await panel.contribute({timeouts:'talk'})
  const stored = [...db.entries()].find(([key])=>key.startsWith('session:'))![1]
  assert.doesNotMatch(JSON.stringify(stored), /"talk"/)
  db.delete(rows()[0]![0])
  await panel.load()
  assert.equal(panel.state.session?.contribution, undefined)
})


test('retention is previewed, stale consent fails, and a later increase cannot revive expired signals', async () => {
  process.env.DEFENDABLE_RETENTION_DAYS = '30'
  try {
    const author = await reflect()
    assert.equal(author.state.session?.retentionDays,30)
    process.env.DEFENDABLE_RETENTION_DAYS = '90'
    await author.contribute({})
    assert.equal(author.state.failure?.code,'conflict')
    assert.equal(rows().length,0)
    process.env.DEFENDABLE_RETENTION_DAYS = '30'
    await author.load()
    await author.contribute({})
    const row = rows()[0]![1] as {day:number;keep:number}
    assert.equal(row.keep,30)
    process.env.DEFENDABLE_RETENTION_DAYS = '90'
    await author.load()
    assert.equal(author.state.session?.contribution?.keep,30)
    row.day -= 30
    await author.load()
    assert.equal(author.state.session?.contribution,undefined)
    const { contributions } = await import('./learning/store')
    assert.deepEqual(await contributions('repo'),[])
  } finally {delete process.env.DEFENDABLE_RETENTION_DAYS}
})

test('a cached move is reused for the same typed answer and mode but not another answer',async()=>{
  const author = await opened()
  const s = author.state.session!
  const context = {accountId:'author',workspaceId:'ws',extension:{repository:{uuid:'repo'},pullRequest:{id:7}}}
  let calls = 0
  setBeforeMove(async()=>{calls++})
  const think = (text:string,final=true)=>handlers.get('session:think')!({context,payload:{text,final,id:s.id,turns:s.turns.length}})
  try {
    assert.ok((await think('Answer')).ready)
    assert.ok((await think('Answer')).ready)
    assert.equal(calls,1)
    await think('Different')
    await think('Different', false)
    assert.equal(calls,3)
  } finally {setBeforeMove(async()=>{})}
})



test('a push during model processing cannot advance the old interview or lose the answer', async () => {
  const panel = await opened()
  setBeforeMove(async()=>setHead('pushed-while-thinking'))
  try {
    await send(panel,'Keep this exact explanation')
    assert.equal(panel.state.failure?.code, 'outdated')
    assert.equal(panel.state.draft,'Keep this exact explanation')
    await panel.load()
    assert.equal(panel.state.session?.asked,1)
    assert.equal(panel.state.session?.outdated,true)
  } finally { setBeforeMove(async()=>{}); setHead('abcdef01') }
})

test('a changed head blocks a pending summary including on reload', async () => {
  const panel = await opened()
  await send(panel)
  const session = panel.state.session!
  const context = {accountId:'author',workspaceId:'ws',extension:{repository:{uuid:'repo'},pullRequest:{id:7}}}
  const cursor = {id:session.id,turns:session.turns.length}
  const result = await handlers.get('session:action')!({context,payload:{...cursor,action:'finish'}})
  assert.equal(result.session?.status,'summarizing')
  setHead('pushed-before-summary')
  try {
    const payload = {id:session.id,turns:result.session!.turns.length}
    assert.equal((await handlers.get('session:summarize')!({context,payload})).problem,'outdated')
    await panel.load()
    await new Promise(resolve=>setImmediate(resolve))
    assert.equal(panel.state.session?.outdated,true)
    assert.equal(panel.state.busy,'')
    assert.equal(panel.state.failure,null)
    assert.equal(panel.state.session.summary,null)
  } finally {setHead('abcdef01')}
})

test('a stale summary cannot erase a badge or contribution confirmed in another tab', async () => {
  const panel = await reflect()
  const stale = client()
  await stale.load()
  await panel.share(true)
  await panel.contribute({timeouts:'doc'})
  await stale.startOver()
  assert.equal(stale.state.failure?.code, 'conflict')
  await panel.load()
  assert.equal(panel.state.session?.shared,true)
  assert.equal(panel.state.session?.contribution?.requests.timeouts,'doc')
})



test('a hint survives reload and excludes only that topic from repository signals', async () => {
  db.clear()
  const drafts = new Map<string,string>()
  const panel = client('author', drafts)
  await panel.start(true)
  panel.revealHint()
  const resumed = client('author', drafts)
  await resumed.load()
  await send(resumed)
  await send(resumed)
  await send(resumed)
  assert.ok(resumed.state.session?.summary?.items.some(item=>item.questionId==='q1'))
  assert.deepEqual(resumed.state.session?.signals, [])
  assert.equal(drafts.size,0)
  await resumed.contribute({})
  assert.equal(rows().length,0)
})

test('skipping an opened hint does not apply it to a later answer',async()=>{
  const panel = await opened()
  await send(panel)
  panel.revealHint()
  await panel.action('skip')
  await send(panel)
  assert.deepEqual(panel.state.session?.signals,[{concept:'timeouts', outcome:'open'}])
})

const day = 86_400_000
const sessionRow = 'session:author:repo:7'
const contextRow = 'context:author:repo:7'

test('unfinished reflections and repository context expire together even if Forge returns stale rows', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const panel = await opened()
  assert.equal(ttlSeconds.get(contextRow), 30 * 86400)
  t.mock.timers.tick(29 * day)
  await send(panel)
  assert.equal(ttlSeconds.get(sessionRow), 86400)
  t.mock.timers.tick(day)
  await panel.load()
  assert.equal(panel.state.session, null)
  await panel.start(true)
  assert.equal(panel.getState().session?.asked, 1)
  assert.equal(panel.getState().session?.turns.length, 1)
})

test('consent remains revocable for its full lifetime and reading never renews the badge', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const panel = await reflect()
  await panel.share(true)
  const reviewer = client('reviewer')
  t.mock.timers.tick(89 * day)
  await panel.contribute({})
  assert.equal(ttlSeconds.get(sessionRow), 90 * 86400)
  assert.equal(db.has(contextRow), false)
  t.mock.timers.tick(89 * day)
  await panel.load()
  assert.ok(panel.state.session?.contribution)
  await reviewer.load()
  assert.ok(reviewer.state.review?.badge)
  t.mock.timers.tick(day)
  await reviewer.refreshReview()
  assert.equal(reviewer.state.review?.badge, null)
  await panel.load()
  assert.equal(panel.state.session, null)
})

test('a model response arriving after expiry cannot restore an interview', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  const panel = await opened()
  setBeforeMove(async () => t.mock.timers.tick(30 * day))
  try {
    await send(panel)
    assert.equal(panel.state.session, null)
    assert.equal(panel.state.failure?.code, 'conflict')
  } finally { setBeforeMove(async () => {}) }
})

test('legacy author visit sets TTL once without changing the shared badge or the withdrawal pointer', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 11, 15) })
  const panel = await reflect()
  await panel.contribute({})
  await panel.share(true)
  const saved = db.get(sessionRow) as { expiresAt?: number; contributionKey: string }
  delete saved.expiresAt
  ttlSeconds.delete(sessionRow)
  const reviewer = client('reviewer')
  await reviewer.load()
  assert.equal(ttlSeconds.has(sessionRow), false)
  await panel.load()
  assert.equal(ttlSeconds.get(sessionRow), 90 * 86400)
  assert.equal(panel.state.session?.shared, true)
  assert.ok(panel.state.session?.contribution)
  assert.equal((db.get(sessionRow) as typeof saved).contributionKey, saved.contributionKey)
  t.mock.timers.tick(day)
  await panel.load()
  t.mock.timers.tick(89 * day)
  await panel.load()
  assert.equal(panel.state.session, null)
})

test('a share saved in an older format stays hidden from reviewers until the author shares again', async () => {
  const panel = await reflect()
  await panel.share(true)
  const saved = db.get(sessionRow) as { badgeVersion?: number }
  delete saved.badgeVersion
  const reviewer = client('reviewer')
  await reviewer.load()
  assert.equal(reviewer.state.review?.badge, null)
  await panel.load()
  assert.equal(panel.state.session?.shared, false)
  assert.equal(panel.state.session?.badge?.name, 'Explored by the author')
  await panel.share(true)
  await reviewer.refreshReview()
  assert.equal(reviewer.getState().review?.badge?.message, panel.state.session?.badge?.message)
})

test('revoked access blocks repeated resolver calls and clears open panels', async () => {
  const owner = await reflect()
  await owner.share(true)
  const reader = client('reader')
  await reader.load()
  assert.ok(reader.state.review?.badge)
  const { id, turns, summaryRevision } = owner.state.session!
  const context = { accountId: 'author', workspaceId: 'ws', extension: { repository: { uuid: 'repo' }, pullRequest: { id: 7 } } }
  const payload = { id, turns: turns.length, summaryRevision }
  deniedPRs.add(7)
  try {
    for (const name of ['session:think', 'session:summarize']) {
      assert.deepEqual(await handlers.get(name)!({ context, payload }), { problem: 'access' })
    }
    await reader.refreshReview()
    assert.equal(reader.state.review?.badge, null)
    assert.equal(reader.state.failure?.code, 'access')
    await owner.share(false)
    assert.equal(owner.state.session, null)
    assert.equal(owner.state.failure?.code, 'access')
  } finally { deniedPRs.delete(7) }
  await reader.refreshReview()
  assert.equal(reader.state.review?.badge, null)
})

test('a reviewer cannot pass an author identity or session cursor in the payload to bypass isolation', async () => {
  const owner = await reflect()
  await owner.share(true)
  const {id, turns, summaryRevision} = owner.state.session!
  const context = {accountId:'reader',workspaceId:'ws',extension:{repository:{uuid:'repo'},pullRequest:{id:7}}}
  const payload = {accountId:'author', id, turns:turns.length, summaryRevision}
  for (const action of ['share','contribute','feedback','reset','think','summarize']) {
    assert.deepEqual(await handlers.get('session:' + action)!({context,payload}), {problem:'conflict'})
  }
  const visible = await handlers.get('session:get')!({context,payload})
  assert.ok(visible.review?.badge)
  assert.equal(visible.session, undefined)
  assert.doesNotMatch(JSON.stringify(visible), /It is not safe|private|contributionKey/)
})

test('the demo reader follows permission changes and sees only the unexpired badge', async () => {
  const panel = await reflect()
  await panel.share(true)
  const load = (flags: string) => handlers.get('session:get')!({
    context: fixtureContext(new URLSearchParams('review&' + flags), 'session:get'),
  })
  assert.deepEqual(await load('deny'), { problem: 'access' })
  assert.ok((await load('restore')).review?.badge)
  assert.equal((await load('pushed')).review?.badge, null)
  assert.equal((await load('expired')).review?.badge, null)
})

test('a configured guide is private to the author and never copied to a badge', async () => {
  const url = 'https://example.atlassian.net/wiki/spaces/ENG/pages/123#Timeouts'
  process.env.DEFENDABLE_RESOURCES = JSON.stringify({repo:{pages:{timeouts:url}}})
  try {
    const author = await reflect()
    assert.equal(author.state.session?.summary?.items[0]?.reference, url)
    await author.share(true)
    const reader = client('reviewer')
    await reader.load()
    assert.ok(reader.state.review?.badge)
    assert.equal(JSON.stringify(reader.state).includes(url), false)
  } finally { delete process.env.DEFENDABLE_RESOURCES }
})

test('team scenarios scope each speaker to their own PR and keep the reader separate', async () => {
  const params = new URLSearchParams('repo=team&pr=42')
  const context = fixtureContext(params, 'session:start')
  const response = await handlers.get('session:start')!({context})
  assert.equal(response.session?.status, 'asking')
  params.set('review', '')
  const reader = fixtureContext(params, 'session:get')
  assert.deepEqual(await handlers.get('session:get')!({context:reader}), {review:{badge:null}})
})
