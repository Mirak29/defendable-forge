// The explain-back panel: the conversation (interview.ts) given Forge and the
// browser's voice, drawn state by state (views.tsx).
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import Button from '@atlaskit/button/new'
import { invoke, router } from '@forge/bridge'
import { canListen, listen, speak, stopSpeaking } from './voice'
import { Tour } from './insights'
import { COPY, micProblemOf, shortcutKey } from './copy'
import { Interview, type Deps, type InterviewState, type VoiceState } from './interview'
import { ConfirmStartOver, Conversation, Intro, Loading, Notice, Panel, ProblemNotice, SummaryView, Writing, type Copy } from './views'
import type { Reply, SessionView } from '../src/types'

const SHORTCUT = shortcutKey(navigator.platform)

async function askForMicrophone(): Promise<string | null> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    stream.getTracks().forEach((track) => track.stop())
    return null
  } catch (error) {
    const name = error instanceof DOMException ? error.name : ''
    return name === 'NotFoundError' ? 'audio-capture' : name === 'NotAllowedError' ? 'not-allowed' : 'unavailable'
  }
}

const BROWSER: Deps = {
  drafts: {
    get: key => sessionStorage.getItem(key),
    set: (key, text) => sessionStorage.setItem(key, text),
    delete: key => sessionStorage.removeItem(key),
  },
  ask: (resolver, payload) => (invoke(resolver, payload) as Promise<Reply>).catch((): Reply => ({ problem: 'unexpected' })),
  canListen,
  listen,
  speak,
  stopSpeaking,
  askForMicrophone,
}

type StartOver = { confirming: boolean; onStartOver: () => void; onConfirm: () => void; onCancel: () => void }
type ScreenProps = { interview: Interview; state: InterviewState; t: Copy; problem: ReactNode; startOver: StartOver }

export function App() {
  const [interview] = useState(() => new Interview(BROWSER))
  const state = useSyncExternalStore(interview.subscribe, interview.getState)
  const [confirming, setConfirming] = useState(false)
  useEffect(() => {
    void interview.load()
    return () => interview.dispose()
  }, [interview])

  const reviewing = Boolean(state.review)
  useEffect(() => {
    if (!reviewing) return
    const refresh = () => {
      if (document.visibilityState === 'visible') void interview.refreshReview()
    }
    const timer = setInterval(refresh, 15_000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [interview, reviewing])

  const t = COPY
  const confirm = () => {
    setConfirming(false)
    void interview.startOver()
  }
  const startOver = { confirming, onStartOver: () => { interview.pause(); setConfirming(true) }, onConfirm: confirm, onCancel: () => setConfirming(false) }
  const problem = state.failure && (
    <ProblemNotice t={t} code={state.failure.code} onRetry={state.failure.retry} onStartOver={startOver.onStartOver} />
  )
  return (
    <Tour panel>{open => <Panel>
      <SessionNotices state={state} interview={interview} t={t} />
      <Screen interview={interview} state={state} t={t} problem={problem} startOver={startOver} />
      <SampleEntry state={state} confirming={confirming} start={() => open('sample')} />
    </Panel>}</Tour>
  )
}

// Keep active answers, voice controls and destructive confirmations in view.
function SampleEntry({ state, confirming, start }: { state: InterviewState; confirming: boolean; start: () => void }) {
  // Readers and authors who have not started get the sample; an author's own reflection stays in focus.
  if (confirming || state.busy || state.session) return null
  return <div className="def-row def-try">
    {state.review && <span>Only the author can explore this change. Try a private example instead.</span>}
    <Button appearance={state.review ? 'primary' : 'default'} onClick={start}>Try a sample PR</Button>
  </div>
}

function SessionNotices({ state, interview, t }: Pick<ScreenProps, 'state' | 'interview' | 't'>) {
  const { session, displaced } = state
  const stop = { label: t.share.stop, onClick: () => void interview.share(false) }
  return (
    <>
      {session?.partial && <Notice appearance="warning" message={t.partial} />}
      {session?.outdated && <Notice appearance="warning" message={t.problems.outdated} action={session.shared ? stop : undefined} />}
      {displaced && <Notice appearance="warning" message={{ title: t.unsent, body: displaced }} />}
    </>
  )
}

function Reviewer({ badge, t }: { badge: SessionView['badge']; t: Copy }) {
  const message = badge ? { title: badge.name, body: badge.message } : t.noBadge
  return <Notice appearance="information" message={message} />
}

/** The panel for where the conversation stands. */
function Screen({ interview, state, t, problem, startOver }: ScreenProps) {
  const { session } = state
  if (state.busy === 'load') return <Loading label={t.loading} />
  if (state.review) return problem || <Reviewer badge={state.review.badge} t={t} />
  if (!session) {
    if (problem) return problem
    const start = (typed: boolean) => void interview.start(typed)
    return <Intro t={t} canListen={canListen} preparing={state.busy === 'plan'} onStart={start} />
  }
  return <Author interview={interview} state={state} t={t} problem={problem} startOver={startOver} session={session} />
}

type AuthorProps = ScreenProps & { session: SessionView }

function teamAction(session: SessionView, interview: Interview) {
  if (session.outdated && !session.contribution) return
  return (requests: import('../src/learning/taxonomy').Requests | null) => void interview.contribute(requests)
}

function Author({ interview, state, t, problem, startOver, session }: AuthorProps) {
  const heading = useRef<HTMLHeadingElement>(null)
  const previous = useRef(session.status)
  useEffect(() => {
    const finished = previous.current !== session.status && session.status === 'done'
    previous.current = session.status
    if (finished) heading.current?.focus({ preventScroll: true })
  }, [session.status])
  if (session.summary) {
    return (
      <SummaryView
        heading={heading}
        problem={problem}
        t={t}
        retentionDays={session.retentionDays}
        signals={session.signals}
        contribution={session.contribution}
        onContribute={teamAction(session, interview)}
        summary={session.summary}
        onFeedback={session.outdated ? undefined : update => void interview.feedback(update)}
        saving={state.busy === 'share'}
        prUrl={session.prUrl}
        share={session.badge && { badge: session.badge, shared: session.shared, busy: state.busy === 'share', onChange: (on) => void interview.share(on) }}
        onOpen={url => void router.navigate(url)}
        {...startOver}
      />
    )
  }
  if (session.outdated) return <EarlierCommit startOver={startOver} t={t} draft={state.draft} />
  if (session.status !== 'asking') return <PreparingSummary t={t} problem={problem} startOver={startOver} />
  return <Talking interview={interview} state={state} session={session} t={t} problem={problem} startOver={startOver} />
}

function EarlierCommit({ startOver, t, draft }: Pick<ScreenProps, 'startOver' | 't'> & { draft: string }) {
  if (startOver.confirming) return <ConfirmStartOver t={t} message={t.confirmConversation} {...startOver} />
  return <>
    {draft && <Notice appearance="information" message={{ title: t.unsent, body: draft }} />}
    <Button onClick={startOver.onStartOver}>{t.startOver}</Button>
  </>
}

function PreparingSummary({ startOver, t, problem }: Pick<ScreenProps, 'startOver' | 't' | 'problem'>) {
  if (startOver.confirming) return <ConfirmStartOver t={t} message={t.confirmConversation} {...startOver} />
  return problem ?? <Writing t={t} />
}

function Talking({ interview, state, session, t, problem, startOver }: AuthorProps) {
  const last = session.turns.at(-1)
  const thinking = state.busy === 'think' || state.busy === 'commit'
  return (
    <Conversation
      t={t}
      asked={session.asked}
      total={session.total}
      followUp={session.followUp}
      location={session.location}
      prUrl={session.prUrl}
      onOpen={url => {
        interview.pause()
        void router.open(url).catch(() => router.navigate(url))
      }}
      voice={state.voice}
      thinking={thinking}
      lead={last?.lead}
      question={last?.text ?? ''}
      draft={state.draft}
      help={helpText(t, { thinking, voice: state.voice, silent: state.silent, manual: Boolean(state.manual), typed: Boolean(state.draft.trim()), blocked: state.blocked || Boolean(session.typed) })}
      canListen={canListen && !session.typed}
      blocked={state.blocked}
      notice={
        <>
          {state.mic && <Notice appearance="warning" message={micProblemOf(state.mic, t.mic)} />}
          {problem}
        </>
      }
      onDraft={(value) => interview.type(value)}
      hint={session.hint}
      onHint={() => interview.revealHint()}
      onSkip={() => void interview.action('skip')}
      onFinish={session.turns.some(t => t.role === 'dev') ? () => void interview.action('finish') : undefined}
      onSend={() => void interview.send()}
      onPause={() => interview.pause()}
      onResume={() => interview.resume()}
      onRepeat={() => interview.repeat()}
      {...startOver}
    />
  )
}

function listeningHelp(t: Copy, state: { manual: boolean; silent: boolean }) {
  if (state.manual) return t.help.manual(SHORTCUT)
  return state.silent ? t.help.silent : t.help.listening
}

/** The line under the answer: what the panel is doing and what the person can do now. */
function helpText(t: Copy, state: { thinking: boolean; voice: VoiceState; silent: boolean; manual: boolean; typed: boolean; blocked: boolean }) {
  if (state.thinking) return t.help.thinking
  if (!canListen || (state.blocked && state.voice !== 'listening')) return t.help.noVoice(SHORTCUT)
  if (state.voice === 'speaking') return t.help.speaking
  if (state.voice === 'listening') return listeningHelp(t, state)
  return state.typed ? t.help.typed(SHORTCUT) : t.help.paused
}
