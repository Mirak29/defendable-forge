import { test } from 'node:test'
import assert from 'node:assert/strict'
import { db, handlers } from '../dev/fixture'
import { dayNow, type Contribution } from './learning/taxonomy'

const context = { accountId: 'viewer', workspaceId:'ws', extension:{ repository:{ uuid:'{repo}' } } }
async function page(repo = '{repo}') {
  return handlers.get('team:get')!({context:{...context,extension:{repository:{uuid:repo}}}, payload:{repoUuid:'repo'}})
}

function seed(count = 12, people = 5, age = 0, outcome: Contribution['signals'][number]['outcome'] = 'open') {
  const rows: Contribution[] = []
  for(let i = 0; i < count; i++) {
    const row: Contribution = { participant:'actor-' + (i % people), day:dayNow()-age, requests:{}, signals:[{concept:'timeouts', outcome}] }
    db.set('learning:v1:repo:' + db.size, row)
    rows.push(row)
  }
  return rows
}

test('a repository report never leaks people or small groups across pages or repositories', async () => {
  db.clear()
  seed(100,1)
  assert.deepEqual((await page()).insights, [])
  db.clear()
  seed(11)
  assert.deepEqual((await page()).insights, [])
  seed(1)
  assert.deepEqual((await page()).insights, []) // fourth discussion from one contributor
  db.clear()
  seed(12)
  const data = await page()
  assert.equal(data.insights?.[0]?.concept, 'timeouts')
  assert.equal(data.insights?.[0]?.period, 30)
  assert.doesNotMatch(JSON.stringify(data), /actor|participant|requests|day|repo|signals/)
  assert.deepEqual((await page('elsewhere')).insights, [])
  assert.equal((await page('denied')).problem, 'access')
})

test('older activity uses a labeled 90-day window and expired records disappear', async () => {
  db.clear()
  seed(12, 5, 90)
  assert.deepEqual((await page()).insights, [])
  seed(12, 5, 30, 'clear')
  assert.equal((await page()).insights?.[0]?.period, 90)
  assert.equal((await page()).insights?.[0]?.kind, 'strength')
})

test('one prolific participant cannot steer the group', async () => {
  db.clear()
  seed(60, 1)
  seed(18, 6, 1, 'clear')
  assert.equal((await page()).insights?.[0]?.kind, 'strength')
})

import { recommendations } from './learning/recommendations'
import { aggregate } from './learning/aggregate'
test('requests from five people take priority. One opinion cannot surface as group demand', () => {
  const rows = seed(12)
  rows[0]!.requests.timeouts = 'doc'
  assert.equal(recommendations(aggregate(rows))[0]?.format, 'talk')
  for (const row of rows.slice(0, 5)) row.requests.timeouts = 'doc'
  const first = recommendations(aggregate(rows))[0]!
  assert.equal(first.format, 'doc')
  assert.match(first.why, /requested/)
})

test('no inference on mixed results, prioritize explicit requests, maximum three suggestions', () => {
  assert.deepEqual(recommendations([{concept:'rules',kind:'mixed',period:30}]), [])
  const rows = recommendations([
    {concept:'retries',kind:'open',period:30}, {concept:'timeouts',kind:'open',period:90},
    {concept:'rules',kind:'open',period:30}, {concept:'logging',kind:'mixed',period:30,request:'doc'}
  ])
  assert.equal(rows.length, 3)
  assert.equal(rows[0]?.concept, 'logging')
  assert.equal(rows.find(r => r.concept === 'rules')?.format, 'doc')
})

import { example, sections } from './learning/report'
test('example is separate from real rows and covers action, strength and fallback period', () => {
  const rows = example()
  const report = sections(rows)
  assert.equal(report.actions[0]?.format, 'talk')
  assert.equal(report.actions[1]?.format, 'doc')
  assert.equal(report.strengths[0]?.concept, 'contracts')
  assert.equal(report.actions[1]?.period, 90)
  assert.equal(sections([]).actions.length, 0)
})

import { draft } from './learning/draft'
import { concepts } from './learning/taxonomy'
test('talks and guides are topic-specific and derived only from public concept names', () => {
  for (const concept of Object.keys(concepts) as (keyof typeof concepts)[]) {
    const talk = draft(concept, 'talk')
    const guide = draft(concept, 'doc')
    assert.match(talk,/20 min/)
    assert.ok(guide.includes(concepts[concept][1]))
    assert.match(guide, /Verify/)
    assert.doesNotMatch(talk+guide, /undefined|actor-|main.ts|reviewer|PR #/)
    assert.notEqual(talk, guide)
  }
})


import { destination, resources, task } from './learning/actions'
test('handoff limits navigation to Cloud spaces and Jira projects and never carries draft text', () => {
  assert.equal(destination('Confluence','https://acme.atlassian.net/wiki/spaces/ENG/pages/123/Foo?share=abc#Plan'), 'https://acme.atlassian.net/wiki/spaces/ENG/pages/123/Foo#Plan')
  assert.equal(destination('Jira','https://acme.atlassian.net/jira/software/projects/PAY/boards/7'), 'https://acme.atlassian.net/jira/software/projects/PAY/boards/7')
  for (const url of ['javascript:alert(1)','https://user@acme.atlassian.net/wiki/spaces/A','https://acme.atlassian.net.evil.com/wiki/spaces/A','https://acme.atlassian.net/wiki/spaces/A/../../login','https://acme.atlassian.net/jira/projects/A','http://acme.atlassian.net/wiki/spaces/A']) {
    assert.equal(destination('Confluence',url),undefined)
  }
  assert.equal(destination('Jira','https://acme.atlassian.net/wiki/spaces/ENG'),undefined)
  assert.match(task('timeouts','talk'),/20.min.*Timeouts/)
  assert.match(task('transactions','doc'),/Transaction boundaries/)
})
test('only mapped references in the selected repository reach the reader', () => {
  const url = 'https://acme.atlassian.net/wiki/spaces/ENG/pages/17#Deadline'
  const raw = JSON.stringify({repo:{pages:{timeouts:url,privacy:'https://example.org/', bogus:url}}})
  assert.deepEqual(resources('repo',raw)?.pages,{timeouts:url})
  assert.equal(resources('elsewhere',raw),undefined)
  assert.equal(resources('repo','broken'),undefined)
  assert.match(draft('timeouts','doc'),/Review checklist/)
})



import { editor } from './learning/actions'
test('Confluence opens a standard page editor, never a live doc or shared URL', () => {
  assert.equal(editor('Confluence','https://acme.atlassian.net/wiki/spaces/DEV/pages/42/Name?bad=1#Heading'), 'https://acme.atlassian.net/wiki/create-content/page?spaceKey=DEV&parentPageId=42&withFallback=true')
  assert.equal(editor('Confluence','https://acme.atlassian.net/wiki/spaces/DEV'), 'https://acme.atlassian.net/wiki/create-content/page?spaceKey=DEV&withFallback=true')
  assert.equal(editor('Jira','https://acme.atlassian.net/jira/projects/DEMO'), 'https://acme.atlassian.net/jira/projects/DEMO')
  assert.equal(editor('Jira','https://example.org/'),undefined)
})


import { progression } from './learning/progress'
test('comparisons require consistent model, scope and enough returning people on both sides', () => {
  const rows = [...seed(12,6,0,'clear'), ...seed(12,6,30,'open'), ...seed(12,6,60,'open')]
  assert.deepEqual(progression(rows), {})
  const cohort = rows.map(row => ({...row, series: 'v1', size: 'short' as const}))
  assert.deepEqual(progression(cohort), {timeouts:['open','open','strength']})
  assert.deepEqual(progression(cohort.slice(1)), {})
  const changed = (patch:object) => cohort.map((row,i)=> i>=12 ? {...row,...patch} : row)
  assert.deepEqual(progression(changed({series:'v2'})), {})
  assert.deepEqual(progression(changed({size:'long'})), {})
  assert.deepEqual(progression(changed({participant:'new'})), {})
  assert.deepEqual(progression(cohort.slice(0,24)), {timeouts:['open','strength']})
  assert.deepEqual(progression(cohort.map(r=>({...r,day:r.day-30}))), {})
})



test('only a fixed group of readable repositories can surface a shared pattern', async () => {
  db.clear()
  const rows = seed(12)
  const group = () => handlers.get('team:group')!({context,payload:{repos:['repo','elsewhere']}})
  process.env.DEFENDABLE_GROUP = 'repo,other'
  try {
    assert.deepEqual((await group()).insights, [])
    rows.forEach((row,i)=>db.set('learning:v1:other:' + i,row))
    const shared = await group()
    assert.equal(shared.insights?.[0]?.kind,'open')
    assert.doesNotMatch(JSON.stringify(shared), /actor|participant|requests|day|signals/)
    db.delete('learning:v1:other:4')
    assert.deepEqual((await group()).insights, [])
    process.env.DEFENDABLE_GROUP = 'repo,denied'
    assert.equal((await group()).problem, 'access')
    process.env.DEFENDABLE_GROUP = 'repo,repo'
    assert.equal((await group()).problem, 'access')
    process.env.DEFENDABLE_GROUP = 'elsewhere,other'
    assert.equal((await group()).problem, 'access')
  } finally {delete process.env.DEFENDABLE_GROUP}
})


import { usageEvent } from './usage'
test('AI usage counts tokens and credits without content, with an explicit unpriced fallback', () => {
  const report = usageEvent('model', {input_tokens:2000,output_tokens:1000}, {inputCreditsPerMillionTokens:10,outputCreditsPerMillionTokens:100})
  assert.deepEqual(report,{model:'model',input:2000,output:1000,credits:0.12})
  assert.equal(usageEvent('model',undefined).credits,null)
  assert.equal(usageEvent('model',{input_tokens:3,output_tokens:2}).credits,null)
})
