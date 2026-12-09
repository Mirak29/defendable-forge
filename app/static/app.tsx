// The explain-back panel, built with Atlassian Design System components so it
// reads as part of Bitbucket (see docs/DESIGN.md). Hands-free: the question
// is read aloud, then the panel listens; at each pause the model judges
// whether the answer is over.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { invoke } from '@forge/bridge'
import Button from '@atlaskit/button/new'
import { ButtonGroup } from '@atlaskit/button'
import SectionMessage from '@atlaskit/section-message'
import Lozenge from '@atlaskit/lozenge'
import Spinner from '@atlaskit/spinner'
import TextArea from '@atlaskit/textarea'
import Heading from '@atlaskit/heading'
import Select from '@atlaskit/select'
import { Code } from '@atlaskit/code'
import { Box, Inline, Stack, Text, xcss } from '@atlaskit/primitives'
import { token } from '@atlaskit/tokens'
import MicrophoneIcon from '@atlaskit/icon/core/microphone'
import AiSparkleIcon from '@atlaskit/icon/core/ai-sparkle'
import { canListen, listen, speak, stopSpeaking, type Listener } from './voice'
import { pauseToCheck } from './turn-taking'
import type { Lang, Reply, SessionView, Status, SummaryItem } from '../src/types'

type Busy = '' | 'plan' | 'answer' | 'summary' | 'reset' | 'load'
type VoiceState = 'idle' | 'speaking' | 'listening' | 'paused'

const LANG_OPTIONS = [
  { label: 'English', value: 'en' as Lang },
  { label: 'Français', value: 'fr' as Lang },
]

const BUSY_TEXT: Record<Exclude<Busy, ''>, string> = {
  plan: 'Reading your pull request…',
  answer: 'Thinking…',
  summary: 'Writing your summary…',
  reset: 'Starting over…',
  load: 'Loading…',
}

const STATUS: Record<Lang, Record<Status, { label: string; appearance: 'success' | 'moved' | 'default' }>> = {
  en: {
    clear: { label: 'Clear', appearance: 'success' },
    recheck: { label: 'Review', appearance: 'moved' },
    not_discussed: { label: 'Not discussed', appearance: 'default' },
  },
  fr: {
    clear: { label: 'Clair', appearance: 'success' },
    recheck: { label: 'À revoir', appearance: 'moved' },
    not_discussed: { label: 'Non abordé', appearance: 'default' },
  },
}

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))
const ask = (name: string, payload?: Record<string, unknown>) =>
  (invoke(name, payload) as Promise<Reply>).catch((error: unknown): Reply => ({ error: messageOf(error) }))

const questionStyle = xcss({ backgroundColor: 'color.background.neutral', borderRadius: 'radius.large', padding: 'space.200' })
const itemStyle = xcss({ borderColor: 'color.border', borderStyle: 'solid', borderWidth: 'border.width', borderRadius: 'radius.large', padding: 'space.150' })
const quoteStyle = xcss({ borderInlineStartColor: 'color.border', borderInlineStartStyle: 'solid', borderInlineStartWidth: 'border.width.selected', paddingInlineStart: 'space.100' })

export function App() {
  const [session, setSession] = useState<SessionView | null>(null)
  const [busy, setBusy] = useState<Busy>('load')
  const [error, setError] = useState('')
  const [draft, setDraft] = useState('')
  const [lang, setLang] = useState<Lang>('en')
  const [voice, setVoice] = useState<VoiceState>('idle')

  // Values the voice loop reads between renders.
  const live = useRef({ session: null as SessionView | null, draft: '', busy: '' as Busy, voice: 'idle' as VoiceState })
  live.current = { session, draft, busy, voice }
  const listener = useRef<Listener | null>(null)
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined)
  const lastSpeechAt = useRef(0)
  const waitingSince = useRef<number | null>(null)
  const judging = useRef<{ text: string; askedAt: number } | null>(null)
  const spokenTurns = useRef(0)

  const stopListening = useCallback(() => {
    listener.current?.stop()
    listener.current = null
    clearInterval(timer.current)
    timer.current = undefined
    waitingSince.current = null
    judging.current = null
  }, [])

  const call = useCallback(
    async (name: string, payload: Record<string, unknown>, next: Busy) => {
      stopListening()
      setBusy(next)
      setError('')
      const result = await ask(name, payload)
      setBusy('')
      if (result.error) {
        setError(result.error)
        setVoice('paused')
        return
      }
      setSession(result.session ?? null)
      setDraft('')
    },
    [stopListening],
  )

  // Asks the model whether the answer is over, while still listening.
  const judge = useCallback(
    async (final: boolean) => {
      const current = live.current.session
      if (!current) return
      const text = live.current.draft
      const asked = { text, askedAt: Date.now() }
      judging.current = asked
      const result = await ask('session:think', { text, turns: current.turns.length, final })
      const spokeMeanwhile = lastSpeechAt.current > asked.askedAt || live.current.draft !== text
      judging.current = null
      if (result.error) return setError(result.error)
      if (result.wait) {
        waitingSince.current ??= Date.now()
        return
      }
      // They took up the thread while the model was thinking: the answer goes on.
      if (spokeMeanwhile || !listener.current) return
      if (result.ready) void call('session:commit', { text }, 'answer')
    },
    [call],
  )

  const startListening = useCallback(() => {
    const current = live.current.session
    if (!canListen || current?.status !== 'asking') return
    stopSpeaking()
    stopListening()
    lastSpeechAt.current = Date.now()
    listener.current = listen(
      current.lang,
      (text) => {
        setDraft(text)
        live.current.draft = text
        lastSpeechAt.current = Date.now()
        waitingSince.current = null // they went on: the earlier "still thinking" is over
      },
      (code) => {
        stopListening()
        setVoice('paused')
        setError(`microphone:${code}`)
      },
      current.vocabulary,
    )
    // A few times a second: is this pause worth asking the model about?
    timer.current = setInterval(() => {
      if (judging.current || live.current.busy) return
      const verdict = pauseToCheck({ text: live.current.draft, lastSpeechAt: lastSpeechAt.current, now: Date.now(), waitingSince: waitingSince.current })
      if (verdict) void judge(verdict === 'final')
    }, 250)
    setVoice('listening')
  }, [judge, stopListening])

  // Reads the interviewer's turn aloud, then listens for the answer.
  const sayThenListen = useCallback(
    async (text: string, spokenLang: Lang) => {
      stopListening()
      setVoice('speaking')
      live.current.voice = 'speaking'
      await speak(text, spokenLang)
      if (live.current.voice !== 'speaking') return // paused or answered meanwhile
      if (live.current.session?.status === 'asking') startListening()
      else setVoice('idle')
    },
    [startListening, stopListening],
  )

  // Each new interviewer turn is spoken once; the summary is asked for when due.
  useEffect(() => {
    if (!session) return
    if (session.turns.length > spokenTurns.current) {
      spokenTurns.current = session.turns.length
      const last = session.turns.at(-1)
      if (last?.role === 'ai') void sayThenListen(last.text, session.lang)
    }
    if (session.status === 'summarizing' && !busy) void call('session:summarize', {}, 'summary')
  }, [session, busy, call, sayThenListen])

  // A session already under way comes back paused: the browser needs a click
  // before it may speak or listen again.
  useEffect(() => {
    void (async () => {
      const result = await ask('session:get')
      setBusy('')
      if (result.error) return setError(result.error)
      spokenTurns.current = result.session?.turns.length ?? 0
      setSession(result.session ?? null)
      setVoice(result.session ? 'paused' : 'idle')
    })()
    return () => {
      stopListening()
      stopSpeaking()
    }
  }, [stopListening])

  // "Send" or a typed answer: final at once, no waiting.
  const send = async () => {
    const text = draft.trim()
    if (!text || busy || !session) return
    stopListening()
    setBusy('answer')
    const result = await ask('session:think', { text, turns: session.turns.length, final: true })
    setBusy('')
    if (result.error) {
      setError(result.error)
      setVoice('paused')
      return
    }
    if (result.ready) void call('session:commit', { text }, 'answer')
  }

  const pause = () => {
    stopListening()
    stopSpeaking()
    live.current.voice = 'paused'
    setVoice('paused')
  }

  const typing = (value: string) => {
    // Typing takes over from the microphone: no automatic sending.
    setDraft(value)
    if (listener.current) pause()
  }

  const restart = () => {
    spokenTurns.current = 0
    void call('session:reset', {}, 'reset')
  }

  let body: ReactNode
  if (busy === 'load') body = null
  else if (!session) body = <Intro lang={lang} onLang={setLang} onStart={() => void call('session:start', { lang }, 'plan')} busy={busy !== ''} />
  else if (session.status === 'done' && session.summary) body = <Summary session={session} onRestart={restart} />
  else if (session.status === 'summarizing') body = <Question session={session} voice={voice} />
  else
    body = (
      <Conversation
        session={session}
        voice={voice}
        draft={draft}
        busy={busy !== ''}
        onDraft={typing}
        onSend={() => void send()}
        onPause={pause}
        onResume={startListening}
        onRepeat={() => {
          const last = session.turns.at(-1)
          if (last) void sayThenListen(last.text, session.lang)
        }}
      />
    )

  return (
    <Box padding="space.100">
      <Stack space="space.200">
        {body}
        {busy && (
          <Inline space="space.100" alignBlock="center">
            <Spinner size="small" />
            <Text color="color.text.subtle">{BUSY_TEXT[busy]}</Text>
          </Inline>
        )}
        {error && <ErrorMessage error={error} />}
      </Stack>
    </Box>
  )
}

function Intro({ lang, onLang, onStart, busy }: { lang: Lang; onLang: (l: Lang) => void; onStart: () => void; busy: boolean }) {
  return (
    <Stack space="space.200">
      <Stack space="space.050">
        <Text as="p">Explain your changes out loud before you merge. A few questions about this pull request, then a note on what to review.</Text>
        <Text as="p" size="small" color="color.text.subtlest">
          Only you can see this conversation and its summary. Your code stays in Atlassian. Voice uses your browser's speech service; you can also type.
        </Text>
      </Stack>
      <Inline space="space.100" alignBlock="center">
        <Box xcss={xcss({ width: '160px' })}>
          <Select
            inputId="defendable-lang"
            aria-label="Language"
            spacing="compact"
            options={LANG_OPTIONS}
            value={LANG_OPTIONS.find((o) => o.value === lang)}
            onChange={(option) => option && onLang(option.value)}
          />
        </Box>
        <Button appearance="primary" onClick={onStart} isDisabled={busy}>
          Start
        </Button>
      </Inline>
    </Stack>
  )
}

const VOICE_LOZENGE: Record<VoiceState, { label: string; appearance: 'new' | 'inprogress' | 'default' } | null> = {
  speaking: { label: 'Speaking', appearance: 'new' },
  listening: { label: 'Listening', appearance: 'inprogress' },
  paused: { label: 'Paused', appearance: 'default' },
  idle: null,
}

function Question({ session, voice }: { session: SessionView; voice: VoiceState }) {
  const lozenge = VOICE_LOZENGE[voice]
  const showProgress = session.status === 'asking'
  return (
    <Stack space="space.100">
      <Inline spread="space-between" alignBlock="center">
        <Text size="small" color="color.text.subtlest">
          {showProgress ? `Question ${session.asked} of ${session.total}` : ''}
        </Text>
        {lozenge && (
          <Lozenge appearance={lozenge.appearance}>
            {lozenge.label}
          </Lozenge>
        )}
      </Inline>
      <Box xcss={questionStyle} role="status" aria-live="polite">
        <Inline space="space.100" alignBlock="start">
          <AiSparkleIcon label="" color={token('color.icon.discovery')} />
          <Text size="large">{session.turns.at(-1)?.text}</Text>
        </Inline>
      </Box>
    </Stack>
  )
}

type ConversationProps = {
  session: SessionView
  voice: VoiceState
  draft: string
  busy: boolean
  onDraft: (value: string) => void
  onSend: () => void
  onPause: () => void
  onResume: () => void
  onRepeat: () => void
}

function Conversation({ session, voice, draft, busy, onDraft, onSend, onPause, onResume, onRepeat }: ConversationProps) {
  const history = session.turns.slice(0, -1)
  return (
    <Stack space="space.200">
      <Question session={session} voice={voice} />
      <Stack space="space.050">
        <label htmlFor="defendable-answer">
          <Text size="small" weight="semibold" color="color.text.subtle">
            Your answer
          </Text>
        </label>
        <TextArea
          id="defendable-answer"
          resize="smart"
          minimumRows={3}
          value={draft}
          placeholder={canListen ? 'Speak or type your answer' : 'Type your answer'}
          onChange={(event) => onDraft(event.currentTarget.value)}
        />
        <Text size="small" color="color.text.subtlest">
          {canListen ? "Pause briefly when you're done. You can edit before sending." : 'Voice needs Chrome or Edge. You can type your answer.'}
        </Text>
      </Stack>
      <ButtonGroup label="Answer actions">
        <Button appearance="primary" onClick={onSend} isDisabled={busy || !draft.trim()}>
          Send
        </Button>
        {canListen &&
          (voice === 'paused' ? (
            <Button iconBefore={MicrophoneIcon} onClick={onResume}>
              Resume
            </Button>
          ) : (
            <Button onClick={onPause}>Pause</Button>
          ))}
        <Button appearance="subtle" onClick={onRepeat}>
          Repeat
        </Button>
      </ButtonGroup>
      {history.length > 0 && (
        <details>
          <summary>
            <Text size="small" color="color.text.subtle">
              Show conversation
            </Text>
          </summary>
          <Stack space="space.100">
            {history.map((turn, index) => (
              <Text as="p" key={index}>
                <Text weight="semibold">{turn.role === 'ai' ? 'Defendable' : 'You'}: </Text>
                {turn.text}
              </Text>
            ))}
          </Stack>
        </details>
      )}
    </Stack>
  )
}

function Summary({ session, onRestart }: { session: SessionView; onRestart: () => void }) {
  const summary = session.summary
  if (!summary) return null
  return (
    <Stack space="space.200">
      <Stack space="space.050">
        <Heading size="xsmall" as="h2">
          {session.lang === 'fr' ? 'Ton résumé' : 'Your summary'}
        </Heading>
        <Text size="small" color="color.text.subtlest">
          {session.lang === 'fr' ? 'Toi seul peux voir ce résumé.' : 'Only you can see this summary.'}
        </Text>
        {summary.overall && <Text as="p">{summary.overall}</Text>}
      </Stack>
      <Stack space="space.100">
        {summary.items.map((item) => (
          <SummaryCard key={item.questionId} item={item} lang={session.lang} />
        ))}
      </Stack>
      <Inline>
        <Button appearance="subtle" onClick={onRestart}>
          Start again
        </Button>
      </Inline>
    </Stack>
  )
}

function SummaryCard({ item, lang }: { item: SummaryItem; lang: Lang }) {
  const status = STATUS[lang][item.status]
  return (
    <Box xcss={itemStyle}>
      <Stack space="space.075">
        <Inline space="space.100" alignBlock="center">
          <Lozenge appearance={status.appearance}>{status.label}</Lozenge>
          <Text weight="semibold">{item.topic}</Text>
        </Inline>
        <Box>
          <Code>{`${item.file}${item.line ? `:${item.line}` : ''}`}</Code>
        </Box>
        {item.note && <Text as="p">{item.note}</Text>}
        {item.quote && (
          <Box as="blockquote" xcss={quoteStyle}>
            <Text color="color.text.subtle">“{item.quote}”</Text>
          </Box>
        )}
      </Stack>
    </Box>
  )
}

function ErrorMessage({ error }: { error: string }) {
  if (error.startsWith('microphone:')) {
    return (
      <SectionMessage appearance="warning" title="Microphone unavailable">
        <Text as="p">Type your answer instead, or allow the microphone in your browser settings.</Text>
      </SectionMessage>
    )
  }
  return (
    <SectionMessage appearance="error" title="Something went wrong">
      <Text as="p">{error}</Text>
    </SectionMessage>
  )
}
