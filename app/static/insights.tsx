import { useEffect, useState, createContext, useContext, useRef, type ReactNode } from 'react'
import { invoke, router } from '@forge/bridge'
import Button from '@atlaskit/button/new'
import Book from '@atlaskit/icon/core/book-with-bookmark'
import Presenter from '@atlaskit/icon/core/presenter-mode'
import Check from '@atlaskit/icon/core/check-circle'
import Lock from '@atlaskit/icon/core/lock-locked'
import { token } from '@atlaskit/tokens'
import { Stack, Text } from '@atlaskit/primitives'
import type { Resources } from '../src/learning/actions'
import { Handoff, Reference } from './handoff'
import { draft } from '../src/learning/draft'
import { example, sections } from '../src/learning/report'
import { minimumDiscussions, minimumPeople, type Insight } from '../src/learning/aggregate'
import type { Suggestion } from '../src/learning/recommendations'
import { concepts, type Concept } from '../src/learning/taxonomy'
import type { Reply } from '../src/types'
import { Sample, StartSample } from './sample'
import './insights.css'

const Fictional = createContext(false)
const Links = createContext<Resources | undefined>(undefined)

function Privacy({ retentionDays }: Pick<Reply,'retentionDays'>) {
  return (
    <details className="def-method">
      <summary><Lock label="" size="small" /> How trends stay private</summary>
      <Stack space="space.100">
        <p>Only voluntary contributions count. Each repository is checked separately. Shared topics require access to every included repository. These patterns describe participating reflections.</p>
        <p>Each topic needs {minimumPeople} contributors and {minimumDiscussions} discussions. Up to three per person count toward that threshold. We look back 30 days first, then 90 if needed.</p>
        <p>We average each person's proportions equally. An open or clarified pattern needs at least 40%, a strength 75%. A pattern or a request must be supported by at least {minimumPeople} people.</p>
        <p>We store topic codes, outcomes, optional suggestions, broad change size, model version, the day and a repository-specific pseudonym for up to {retentionDays} days on new contributions. Older contributions keep their original expiry. No individual view. Withdraw from the reflection on your PR.</p>
      </Stack>
    </details>
  )
}

function Material({ item }: { item: Suggestion }) {
  const links = useContext(Links)
  const demo = useContext(Fictional)
  const [open, setOpen] = useState(false)
  const [text, setText] = useState(() => draft(item.concept, item.format))
  const [message, setMessage] = useState('')
  const title = item.format === 'talk' ? 'Prepare a 20-min talk' : 'Draft a guide'
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setMessage('Copied')
    } catch { setMessage('Select the draft and copy it with your keyboard.') }
  }
  return <Stack space="space.100">
    <div><Button aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close draft' : title}</Button></div>
    {open && <>
      <Text color="color.text.subtle" size="small">Editable example. Changes last until you leave this page. Nothing is published.</Text>
      <textarea aria-label={title} rows={12} value={text} onChange={e => { setText(e.target.value); setMessage('') }} />
      <div className="def-row">
        <Button appearance="primary" onClick={() => void copy()} isDisabled={!text.trim()}>Copy draft</Button>
        <span role="status">{message}</span>
      </div>
      {!demo && <Handoff item={item} text={text} links={links} />}
    </>}
  </Stack>
}

function Opportunity({ item }: { item: Suggestion }) {
  const links = useContext(Links)
  const talk = item.format === 'talk'
  const Icon = talk ? Presenter : Book
  const [domain, topic] = concepts[item.concept]
  return (
    <article className="def-action">
      <span className={talk ? 'def-symbol' : 'def-symbol def-doc'}><Icon label="" /></span>
      <Stack space="space.075">
        <Text size="small" color="color.text.subtle">{talk ? 'Engineering talk' : 'Team guide'} · {domain} · Last {item.period} days</Text>
        <h3>{topic}</h3>
        <details><summary>Why this suggestion?</summary><p>{item.why}</p></details>
        <Reference href={links?.pages[item.concept]} />
        <Material item={item} />
      </Stack>
    </article>
  )
}

const patterns = { strength: 'Often clear', open: 'Worth exploring', mixed: 'Mixed results', clarified: 'Clarified together' }
function Topics({ title, items }: { title: string; items: Insight[] }) {
  if (!items.length) return null
  return <section>
    <h2>{title}</h2>
    {items.map(i => <div key={i.concept} className="def-row def-topic">
      <span className="def-label">
        {i.kind === 'strength' && <Check label="" color={token('color.icon.success')} size="small" />}
        {concepts[i.concept][1]}
      </span>
      <Text color="color.text.subtle" size="small">{patterns[i.kind]} · Last {i.period} days</Text>
    </div>)}
  </section>
}

function Report({ items }: { items: Insight[] }) {
  const { actions, strengths, other } = sections(items)
  return <>
    {!!actions.length && <section>
      <h2>Recommended for your team</h2>
      {actions.map(item => <Opportunity key={item.concept} item={item} />)}
    </section>}
    <Topics items={strengths} title="Team strengths" />
    <Topics items={other} title="Other topics" />
  </>
}

export type Explore = (page: 'sample' | 'example') => void

// Keep real content mounted while exploring so opening an example cannot
// erase a draft, change a contribution choice or trigger a second analysis.
export function Tour({ children, panel = false }: { children: (open: Explore) => ReactNode; panel?: boolean }) {
  const [page, setPage] = useState<'sample' | 'example' | 'workshop'>()
  const previous = useRef<HTMLElement | null>(null)
  const open: Explore = next => {
    if (!page) previous.current = document.activeElement as HTMLElement
    setPage(next)
  }
  useEffect(() => {
    if (!page) previous.current?.focus()
  }, [page])
  const close = () => setPage(undefined)
  const fromSample = page === 'workshop'
  return <>
    <div hidden={!!page}>{children(open)}</div>
    {page && <div className={panel ? 'def-panel def-insights def-embedded' : 'def-panel def-insights'}>
      {page !== 'example' && <div hidden={fromSample}>
        <Sample close={close} team={() => setPage('workshop')} active={!fromSample} />
      </div>}
      {page !== 'sample' && <TeamExample close={close} panel={panel} back={fromSample ? () => open('sample') : undefined} />}
    </div>}
  </>
}

function TeamExample({ close, panel, back }: { close: () => void; panel: boolean; back?: () => void }) {
  const exit = panel ? 'Back to pull request' : 'Back to repository'
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [])
  return <Fictional.Provider value={true}>
    <Stack space="space.200">
      <div className="def-row">
        <h2 ref={heading} tabIndex={-1}>Team insights · Example</h2>
        <Button onClick={back ?? close}>{back ? 'Back to discovery' : exit}</Button>
      </div>
      <div className="def-demo">
        <strong>Example only · Fictional contributions</strong>
        <p>Several developers wanted help with timeouts. Turn that pattern into a short workshop without exposing anyone’s answers.</p>
      </div>
      <Report items={example()} />
      <History progress={{contracts:['open','clarified','strength']}} />
      <p className="def-muted">On your own PR, choose “Help your team learn” after a reflection. Sharing a badge is separate.</p>
      {back && <div><Button onClick={close}>{exit}</Button></div>}
    </Stack>
  </Fictional.Provider>
}

function RealPullRequests({ path }: {path?: string}) {
  const [failed, setFailed] = useState(false)
  return <section className="def-real">
    <Stack space="space.100">
      <h2>Try your own code</h2>
      <p>Open a pull request you created. In <strong>Overview</strong>, expand <strong>Defendable: explore your changes</strong>. Type or speak, then finish after one question if you like.</p>
      {path && <div><Button onClick={() => void router.navigate(path).catch(() => setFailed(true))}>Open pull requests</Button></div>}
      {failed && <p role="status">Choose Pull requests in the Bitbucket sidebar to continue.</p>}
    </Stack>
  </section>
}

function Welcome({ path, open }: {path?: string; open: Explore}) {
  return <Stack space="space.250">
    <header>
      <span className="def-muted">Defendable for Bitbucket</span>
      <h1>Catch what tests can miss</h1>
      <p>AI asks about your code changes. Spot a risk before review, get private feedback and choose what to share with your team.</p>
    </header>
    <div className="def-choices">
      <StartSample start={() => open('sample')} />
      <RealPullRequests path={path} />
    </div>
    <section className="def-team-intro">
      <h2>Team insights</h2>
      <p>Turn recurring questions into workshops and guides. Topics appear after {minimumPeople} people contribute at least {minimumDiscussions} discussions on the same topic.</p>
      <Button appearance="subtle" onClick={() => open('example')}>See a team example</Button>
    </section>
  </Stack>
}

function TeamPage({ data, open }: {data: Reply; open: Explore}) {
  const [scope, setScope] = useState<Reply>()
  const items = data.insights ?? []
  return <Links.Provider value={data.resources}>
    <Stack space="space.250">
      {(items.length > 0 || scope?.insights) && <header>
        <div className="def-row"><h1>Team insights</h1><Button onClick={() => open('sample')}>Try a sample PR</Button></div>
        <Text color="color.text.subtle">Find a topic for your next talk or a guide worth writing.</Text>
      </header>}
      {data.group && <GroupSelector onChange={setScope} />}
      <div hidden={!!scope?.insights}>
        {items.length ? <Stack space="space.250"><Report items={items} /><History progress={data.progress} /></Stack>
          : <Welcome path={data.pullRequests} open={open} />}
      </div>
      {data.insights && <Privacy retentionDays={data.retentionDays} />}
    </Stack>
  </Links.Provider>
}

function History({ progress }: Pick<Reply, 'progress'>) {
  if (!progress || !Object.keys(progress).length) return null
  return <section>
    <h2>Changes over time</h2>
    <Stack space="space.100">
      {(Object.keys(progress) as Concept[]).map(id => <div key={id}>
        <Text weight="medium">{concepts[id][1]}</Text>
        <ol className="def-periods">
          {progress[id]!.map((kind, i, list) => <li key={i}>
            <Text size="small" color="color.text.subtle">{['Last 30 days','31–60 days ago','61–90 days ago'][list.length-1-i]}</Text>
            <div>{patterns[kind]}</div>
          </li>)}
        </ol>
      </div>)}
      <details><summary>How to interpret changes</summary>
        <p>Each period meets the same minimums for returning contributors. We require at least 80% overlap, similar change sizes and the same model and prompt version. Complexity and questions can vary. A shift after a workshop does not prove the workshop caused it.</p>
      </details>
    </Stack>
  </section>
}

function SharedReport({ data }: {data: Reply}) {
  if (!data.insights) return null
  return <Links.Provider value={undefined}>
    <Text weight="medium">{data.names?.join(' · ')}</Text>
    <p>Only matching patterns that meet the privacy minimums in every repository appear here.</p>
    {data.insights.length ? <Report items={data.insights} /> : <p>No common trends yet.</p>}
  </Links.Provider>
}

function GroupSelector({onChange}: {onChange:(scope?:Reply)=>void}) {
  const [data, setData] = useState<Reply>()
  const [busy, setBusy] = useState(false)
  const update = (next?:Reply) => {setData(next); onChange(next)}
  const toggle = async () => {
    if (data?.insights) return update()
    setBusy(true)
    try { update(await invoke('team:group') as Reply) }
    catch { update({problem:'unavailable'}) }
    finally { setBusy(false) }
  }
  return <Stack space="space.150">
    <div><Button isLoading={busy} isDisabled={busy} onClick={() => void toggle()}>
      {data?.insights ? 'Back to this repository' : 'Find shared topics across repositories'}
    </Button></div>
    {data?.problem && <p role="alert">Shared view unavailable. Check access to all repositories or try again.</p>}
    {data && <SharedReport data={data} />}
  </Stack>
}

export function Insights() {
  const [reply, setReply] = useState<Reply>()
  const load = () => {
    setReply(undefined)
    void (invoke('team:get') as Promise<Reply>).then(setReply).catch(() => setReply({ problem: 'unexpected' }))
  }
  useEffect(load, [])
  return <Tour>{open => <div className="def-panel def-insights">
    {reply?.problem && <div role="alert">Team insights unavailable. Check repository access. <Button onClick={load}>Try again</Button></div>}
    <TeamPage data={reply ?? {}} open={open} />
    {!reply && <span className="def-muted" role="status">Loading team insights…</span>}
  </div>}</Tour>
}
