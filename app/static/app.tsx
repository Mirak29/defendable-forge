// The explain-back panel: the conversation (interview.ts) given Forge and the
// browser's voice, drawn state by state (views.tsx).
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { invoke, router } from '@forge/bridge'
import { canListen, listen, speak, stopSpeaking } from './voice'
import { COPY, micProblemOf, shortcutKey } from './copy'
import { Interview, type Deps, type InterviewState, type VoiceState } from './interview'
import { Conversation, Intro, Loading, Notice, Panel, ProblemNotice, SummaryView, Writing, type Copy } from './views'
import type { Reply, SessionView } from '../src/types'

const SHORTCUT = shortcutKey(navigator.platform)

async function askForMicrophone(): Promise<string | null> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    stream.getTracks().forEach((track) => track.stop())
    return null
  } catch (error) {
    const name = error instanceof DOMException ? error.name : ''
    return name === 'NotFoundError' ? 'audio-capture' : name === 'NotAllowedError' ? 'not-allowed' : null
  }
}

const BROWSER: Deps = {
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

  const t = COPY
  const confirm = () => {
    setConfirming(false)
    void interview.startOver()
  }
  const startOver = { confirming, onStartOver: () => setConfirming(true), onConfirm: confirm, onCancel: () => setConfirming(false) }
  const problem = state.failure && (
    <ProblemNotice t={t} code={state.failure.code} onRetry={state.failure.retry} onStartOver={confirm} />
  )
  return (
    <Panel>
      <Screen interview={interview} state={state} t={t} problem={problem} startOver={startOver} />
    </Panel>
  )
}

/** The panel for where the conversation stands. */
function Screen({ interview, state, t, problem, startOver }: ScreenProps) {
  const { session } = state
  if (state.busy === 'load') return <Loading label={t.loading} />
  if (!session) {
    const start = () => void interview.start()
    return (
      <>
        <Intro t={t} canListen={canListen} preparing={state.busy === 'plan'} onStart={start} />
        {problem}
      </>
    )
  }
  if (session.status === 'done' && session.summary) {
    return (
      <>
        <SummaryView t={t} summary={session.summary} prUrl={session.prUrl}
          share={session.badge && { badge: session.badge, shared: session.shared, busy: state.busy === 'share', onChange: (on) => void interview.share(on) }}
          onOpen={(url) => void router.navigate(url)} {...startOver} />
        {problem}
      </>
    )
  }
  if (session.status !== 'asking') return problem ?? <Writing t={t} />
  return <Talking interview={interview} state={state} session={session} t={t} problem={problem} startOver={startOver} />
}

function Talking({ interview, state, session, t, problem, startOver }: ScreenProps & { session: SessionView }) {
  const last = session.turns.at(-1)
  const thinking = state.busy === 'think' || state.busy === 'commit'
  return (
    <Conversation
      t={t}
      progress={t.progress(session.asked, session.total)}
      voice={state.voice}
      thinking={thinking}
      lead={last?.lead}
      question={last?.text ?? ''}
      draft={state.draft}
      help={helpText(t, { thinking, voice: state.voice, silent: state.silent, typed: Boolean(state.draft.trim()), blocked: state.blocked })}
      canListen={canListen}
      blocked={state.blocked}
      notice={
        <>
          {state.mic && <Notice appearance="warning" message={micProblemOf(state.mic, t.mic)} />}
          {problem}
        </>
      }
      onDraft={(value) => interview.type(value)}
      onSend={() => void interview.send()}
      onPause={() => interview.pause()}
      onResume={() => interview.resume()}
      onRepeat={() => interview.repeat()}
      {...startOver}
    />
  )
}

/** The line under the answer: what the panel is doing and what the person can do now. */
function helpText(t: Copy, state: { thinking: boolean; voice: VoiceState; silent: boolean; typed: boolean; blocked: boolean }) {
  if (state.thinking) return t.help.thinking
  if (!canListen || (state.blocked && state.voice !== 'listening')) return t.help.noVoice(SHORTCUT)
  if (state.voice === 'speaking') return t.help.speaking
  if (state.voice === 'listening') return state.silent ? t.help.silent : t.help.listening
  return state.typed ? t.help.typed(SHORTCUT) : t.help.paused
}
