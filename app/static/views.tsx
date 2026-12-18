// What the panel shows, state by state, as pure components built from the
// Atlassian Design System (see docs/DESIGN.md). The panel sits under its
// "Defendable" heading in the pull request overview: content starts flush
// left, like the "Description" text above it, with no frame of its own.
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from 'react'
import './panel.css'
import ClockIcon from '@atlaskit/icon/core/clock'
import LockIcon from '@atlaskit/icon/core/lock-locked'
import OpenIcon from '@atlaskit/icon/core/link-external'
import Button from '@atlaskit/button/new'
import { ButtonGroup } from '@atlaskit/button'
import SectionMessage, { SectionMessageAction } from '@atlaskit/section-message'
import Lozenge from '@atlaskit/lozenge'
import Spinner from '@atlaskit/spinner'
import TextArea from '@atlaskit/textarea'
import Link from '@atlaskit/link'
import { Label } from '@atlaskit/form'
import { Box, Inline, Stack, Text, xcss } from '@atlaskit/primitives'
import { token } from '@atlaskit/tokens'
import MicrophoneIcon from '@atlaskit/icon/core/microphone'
import AiSparkleIcon from '@atlaskit/icon/core/ai-sparkle'
import CheckCircleIcon from '@atlaskit/icon/core/check-circle'
import type { Copy, Message } from './copy'
import { Reference } from './handoff'
import { TeamChoice, type ContributionProps } from './contribution'
import { groupPoints, diffLink } from './summary'
import type { VoiceState } from './interview'
import { MAX_ANSWER_CHARS } from '../src/types'
import type { BadgePreview, Feedback, ProblemCode, SessionView, Status, Summary, SummaryItem } from '../src/types'

export type { Copy }

const ANSWER_ID = 'defendable-answer'
const HELP_ID = 'defendable-answer-help'

// Room under the last row, so focus rings are not cut by the frame.
const panelStyles = xcss({ paddingBlockEnd: 'space.050' })
const pointStyles = xcss({
  borderColor: 'color.border',
  borderStyle: 'solid',
  borderWidth: 'border.width',
  borderRadius: 'radius.large',
  paddingBlock: 'space.150',
  paddingInline: 'space.200',
})
const listStyles = xcss({ listStyle: 'none', margin: 'space.0', padding: 'space.0' })
const quoteStyles = xcss({
  borderInlineStartColor: 'color.border',
  borderInlineStartStyle: 'solid',
  borderInlineStartWidth: 'border.width.selected',
  paddingInlineStart: 'space.150',
})

const sparkle = <AiSparkleIcon label="" color={token('color.icon.discovery')} size="small" />

export const Panel = ({ children }: { children: ReactNode }) => (
  <div className="def-panel">
    <Box xcss={panelStyles}>
      <Stack space="space.200">{children}</Stack>
    </Box>
  </div>
)

/** While the panel finds out where the conversation stands. */
export const Loading = ({ label }: { label: string }) => <Spinner size="small" label={label} />

/** A wait the person can see coming: what is happening, and for how long. */
export const Waiting = ({ text, hint }: { text: string; hint?: string }) => (
  <Inline space="space.100" alignBlock="start" role="status">
    <Box paddingBlockStart="space.025">
      <Spinner size="small" />
    </Box>
    <Stack space="space.025">
      <Text>{text}</Text>
      {hint && (
        <Text size="small" color="color.text.subtlest">
          {hint}
        </Text>
      )}
    </Stack>
  </Inline>
)

type IntroProps = {
  t: Copy
  canListen: boolean
  preparing: boolean
  onStart: (typed: boolean) => void
}

function Wave({ active = false }: { active?: boolean }) {
  return <span aria-hidden="true" className={active ? 'def-wave def-wave-active' : 'def-wave'}><i /><i /><i /><i /><i /></span>
}

export function Intro({ t, canListen, preparing, onStart }: IntroProps) {
  return (
    <Stack space="space.200">
      <div className="def-row">
        <div className="def-title">
          <span className="def-mark"><Wave /></span>
          <h3 className="def-heading">{t.intro}</h3>
        </div>
        <span className="def-label def-duration"><ClockIcon label="" size="small" />{t.duration}</span>
      </div>
      <p>Explore a few questions about this change. Stop after the first if you like. Get a private summary of what to check before review.</p>
      <ol className="def-steps">{t.steps.map(step => <li key={step}>{step}</li>)}</ol>
      {!canListen && <Text as="p" color="color.text.subtle">{t.noVoice}</Text>}
      {preparing ? (
        <Waiting text={t.preparing} hint={t.waitHint} />
      ) : (
        <Inline space="space.100" shouldWrap rowSpace="space.100">
          <Button appearance="primary" onClick={() => onStart(true)}>{t.typeStart}</Button>
          {canListen && <Button iconBefore={MicrophoneIcon} onClick={() => onStart(false)}>{t.start}</Button>}
        </Inline>
      )}
      <div className="def-info def-muted">
        <LockIcon label="" size="small" />
        <span>{t.privacy} {canListen && t.voiceNote}</span>
      </div>
    </Stack>
  )
}

const VOICE_LOZENGE = { speaking: 'new', listening: 'inprogress', paused: 'default' } as const

/** Who has the floor: Defendable speaking, listening, thinking, or paused. */
function VoiceStatus({ t, voice, thinking }: { t: Copy; voice: VoiceState; thinking: boolean }) {
  if (thinking) {
    return (
      <Inline space="space.075" alignBlock="center">
        <Spinner size="xsmall" />
        <Text size="small" color="color.text.subtle">
          {t.status.thinking}
        </Text>
      </Inline>
    )
  }
  if (voice === 'idle') return null
  return (
    <div className="def-label">
      {voice !== 'paused' && <Wave active />}
      <Lozenge appearance={VOICE_LOZENGE[voice]}>{t.status[voice]}</Lozenge>
    </div>
  )
}

type Progress = { asked: number; total: number; followUp?: boolean }
type CodeProps = { location?: SessionView['location']; prUrl: string | null; onOpen: (url: string) => void }

function CodeLink({ location, prUrl, onOpen, hint }: CodeProps & { hint?: string }) {
  if (!location) return null
  const { file, line } = location
  const place = line ? `${file}:${line}` : file
  const href = diffLink(prUrl, file, line)
  if (!href) return <Text color="color.text.subtle">{place}</Text>
  return (
    <Link href={href} onClick={event => { event.preventDefault(); onOpen(href) }}>
      {place}{hint && <> <OpenIcon size="small" label={hint} /></>}
    </Link>
  )
}

type QuestionProps = Progress & CodeProps & { t: Copy; voice: VoiceState; thinking: boolean; lead?: string; question: string }

function Question(props: QuestionProps) {
  const { t, voice, thinking, asked, total, lead, question, followUp } = props
  return (
    <Stack space="space.100">
      <div className="def-row" role="status">
        <div className="def-label">
          {sparkle}
          <Text weight="medium">{t.progress(asked, total)}{followUp && ` · ${t.followUp}`}</Text>
        </div>
        <VoiceStatus t={t} voice={voice} thinking={thinking} />
      </div>
      <div aria-hidden="true" className="def-meter">
        {Array.from({ length: total }, (_, i) => <span key={i} className={i < asked ? 'def-filled' : undefined} />)}
      </div>
      <div className="def-question" aria-live="polite" aria-atomic="true">
        <Stack space="space.075">
          {lead && <Text as="p" color="color.text.subtle">{lead}</Text>}
          <Text as="p" size="large" weight="medium">{question}</Text>
          {props.prUrl && <CodeLink {...props} hint={t.openDiff} />}
        </Stack>
      </div>
    </Stack>
  )
}

type ConfirmProps = { t: Copy; message: string; onConfirm: () => void; onCancel: () => void }

/** Asks before deleting the conversation or its summary. */
export const ConfirmStartOver = ({ t, message, onConfirm, onCancel }: ConfirmProps) => (
  <Inline space="space.150" alignBlock="center" shouldWrap rowSpace="space.100">
    <Text>{message}</Text>
    <ButtonGroup label={t.startOver}>
      <Button appearance="danger" onClick={onConfirm}>
        {t.startOver}
      </Button>
      <Button onClick={onCancel} autoFocus>
        {t.cancel}
      </Button>
    </ButtonGroup>
  </Inline>
)

type ConversationProps = QuestionProps & {
  draft: string
  help: string
  canListen: boolean
  /** the microphone was refused: the answer is typed */
  blocked: boolean
  confirming: boolean
  notice?: ReactNode
  onDraft: (value: string) => void
  hint?: string
  onHint?: () => void
  onSkip?: () => void
  onFinish?: () => void
  onSend: () => void
  onPause: () => void
  onResume: () => void
  onRepeat: () => void
  onStartOver: () => void
  onConfirm: () => void
  onCancel: () => void
}

export const Conversation = (props: ConversationProps) => (
  <Stack space="space.200">
    <Question {...props} />
    {!props.confirming && <TopicHelp key={props.asked} {...props} />}
    <Answer {...props} />
    {props.notice}
    {props.confirming ? (
      <ConfirmStartOver t={props.t} message={props.t.confirmConversation} onConfirm={props.onConfirm} onCancel={props.onCancel} />
    ) : (
      <>
        <AnswerActions {...props} />
        <MoreOptions t={props.t}>
          <Button onClick={props.onStartOver} isDisabled={props.thinking}>{props.t.startOver}</Button>
        </MoreOptions>
      </>
    )}
  </Stack>
)

function TopicHelp({ t, hint, onHint, onPause, onSkip, draft, thinking }: ConversationProps) {
  const [open, setOpen] = useState(false)
  return (
    <Stack space="space.075">
      <Inline space="space.100">
        {hint && !open && <Button isDisabled={thinking} onClick={() => { (onHint ?? onPause)(); setOpen(true) }}>{t.hint}</Button>}
        {onSkip && !draft.trim() && <Button isDisabled={thinking} onClick={onSkip}>{t.skip}</Button>}
      </Inline>
      {open && <div role="status"><Text color="color.text.subtle">{hint}</Text></div>}
    </Stack>
  )
}

function useAnswerFocus(typing: boolean, locked: boolean) {
  const field = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (typing && !locked) field.current?.focus({ preventScroll: true })
  }, [typing, locked])
  return field
}

const sendOnShortcut = (send: () => void) => (event: KeyboardEvent<HTMLTextAreaElement>) => {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.nativeEvent.isComposing) {
    event.preventDefault()
    send()
  }
}

/** The answer as it is heard or typed, and what the person can do now. */
function Answer({ t, draft, thinking, canListen, blocked, help, onDraft, onSend, confirming }: ConversationProps) {
  const field = useAnswerFocus(!canListen || blocked, thinking || confirming)
  const length = draft.trim().length
  const tooLong = length > MAX_ANSWER_CHARS
  return (
    <Stack space="space.050">
      <Label htmlFor={ANSWER_ID}>{t.answer}</Label>
      <TextArea
        id={ANSWER_ID}
        ref={field}
        aria-invalid={tooLong}
        aria-describedby={HELP_ID}
        resize="smart"
        minimumRows={3}
        maxHeight="240px"
        value={draft}
        isReadOnly={thinking || confirming}
        placeholder={canListen && !blocked ? t.placeholder.voice : t.placeholder.typing}
        onChange={(event) => onDraft(event.currentTarget.value)}
        onKeyDown={confirming ? undefined : sendOnShortcut(onSend)}
      />
      <div className="def-row def-muted">
        <div id={HELP_ID} aria-live="polite" className={tooLong ? 'def-error' : ''}>
          {tooLong ? t.problems.too_long.body : help}
        </div>
        <span className="def-counter">{length} / {MAX_ANSWER_CHARS}</span>
      </div>
    </Stack>
  )
}

const invalidAnswer = (draft: string) => !draft.trim() || draft.trim().length > MAX_ANSWER_CHARS

function VoiceToggle({ paused, primary, props }: { paused: boolean; primary: boolean; props: ConversationProps }) {
  const { t, thinking, onPause, onResume } = props
  if (!paused) return <Button onClick={onPause} isDisabled={thinking}>{t.pause}</Button>
  return (
    <Button appearance={primary ? 'primary' : 'default'} iconBefore={MicrophoneIcon} onClick={onResume} isDisabled={thinking}>
      {props.blocked ? t.retryMic : t.resume}
    </Button>
  )
}

function canResume({ canListen, blocked, draft }: ConversationProps, paused: boolean) {
  return canListen && !blocked && paused && !draft.trim()
}

function AnswerActions(props: ConversationProps) {
  const { t, voice, thinking, draft, canListen, onSend, onRepeat } = props
  const paused = voice === 'paused' || voice === 'idle'
  // Offer Resume only when the microphone is usable and the draft is empty.
  const resumeFirst = canResume(props, paused)
  return (
    <div className="def-tools" role="group" aria-label={t.actions}>
      <Button appearance={resumeFirst ? 'default' : 'primary'} onClick={onSend} isDisabled={thinking || invalidAnswer(draft)}>
        {t.send}
      </Button>
      {props.onFinish && !draft.trim() && <Button onClick={props.onFinish} isDisabled={thinking}>{t.finish}</Button>}
      {canListen && <>
        <VoiceToggle props={props} paused={paused} primary={resumeFirst} />
        <Button onClick={onRepeat} isDisabled={thinking}>{t.repeat}</Button>
      </>}
    </div>
  )
}

/** Deleting a reflection stays one click further away than the next step. */
export const MoreOptions = ({ t, children }: { t: Copy; children: ReactNode }) => (
  <details className="def-more">
    <summary>{t.moreOptions}</summary>
    <div className="def-more-body">{children}</div>
  </details>
)

/** While the summary is being written (the closing words are only spoken). */
export const Writing = ({ t }: { t: Copy }) => <Waiting text={t.writing} hint={t.waitHint} />

const STATUS_LOZENGE: Record<Status, 'moved' | 'default' | 'success'> = { recheck: 'moved', not_discussed: 'default', clear: 'success' }

type FeedbackProps = { onFeedback?: (update: Feedback) => void; saving?: boolean }
type PointProps = FeedbackProps & { t: Copy; item: SummaryItem; prUrl: string | null; onOpen: (url: string) => void; unassessed?: boolean }

// Render inline code as text nodes only, never as HTML supplied by the model.
function formatCode(text: string) {
  return text.split(/\x60([^\x60\n]+)\x60/).map((part, i) => i % 2 ? <code key={i}>{part}</code> : part)
}

function PointNotes({ t, item }: Pick<PointProps, 't' | 'item'>) {
  return <>
    {item.note && <Text as="p">{formatCode(item.note)}</Text>}
    {item.reading && (
      <details><summary>Read in {item.reading.path}</summary><Text as="p">{item.reading.excerpt.split(/\*\*([^*\n]+)\*\*/).map((s, i) => i % 2 ? <strong key={i}>{s}</strong> : s)}</Text></details>
    )}
    <Reference href={item.reference} />
    {item.quote && <Box xcss={quoteStyles}><Text as="p" color="color.text.subtle">{t.quote(item.quote)}</Text></Box>}
  </>
}

// Without AI there is no assessment to label or dismiss: only the author's words.
function PointLabel({ t, item, unassessed }: Pick<PointProps, 't' | 'item' | 'unassessed'>) {
  if (unassessed) return <Lozenge>{t.yourAnswer}</Lozenge>
  return item.disputed ? <Lozenge>Dismissed</Lozenge> : <Lozenge appearance={STATUS_LOZENGE[item.status]}>{t.statuses[item.status]}</Lozenge>
}

function SummaryPoint({ t, item, prUrl, onOpen, onFeedback, saving, unassessed }: PointProps) {
  return (
    <Box as="li" xcss={pointStyles}>
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <PointLabel t={t} item={item} unassessed={unassessed} />
          <Text weight="medium">{item.topic}</Text>
        </Inline>
        <CodeLink location={item} prUrl={prUrl} onOpen={onOpen} />
        {!item.disputed && <PointNotes t={t} item={item} />}
        {onFeedback && <Inline><Button spacing="compact" isDisabled={saving}
          onClick={() => onFeedback({ questionId: item.questionId, disputed: !item.disputed })}>
          {item.disputed ? 'Undo dismissal' : 'Not accurate'}
        </Button></Inline>}
      </Stack>
    </Box>
  )
}

type ShareProps = { badge: BadgePreview; shared: boolean; busy: boolean; onChange: (shared: boolean) => void }

type BadgeControls = ShareProps & { t: Copy; preview: boolean; onToggle: () => void }

/** The author sees the exact badge before choosing to share it. */
function ShareBadge({ t, badge, shared, busy, onChange, preview, onToggle }: BadgeControls) {
  const toggle = useRef<HTMLButtonElement>(null)
  const wasShared = useRef(shared)
  useEffect(() => {
    if (wasShared.current !== shared) toggle.current?.focus({ preventScroll: true })
    wasShared.current = shared
  }, [shared])
  return (
    <Stack space="space.100">
      <div className="def-row">
        <div className="def-label" role="status">
          {shared && <CheckCircleIcon label="" color={token('color.icon.success')} size="small" />}
          <Text weight="medium">{shared ? t.share.shared : t.share.title}</Text>
        </div>
        <Inline space="space.075" shouldWrap rowSpace="space.075">
          <Button ref={toggle} aria-expanded={preview} onClick={onToggle}>
            {preview ? t.backToSummary : shared ? t.seeShared : t.preview}
          </Button>
          {shared && <Button isLoading={busy} onClick={() => onChange(false)}>{t.share.stop}</Button>}
        </Inline>
      </div>
      {preview && <BadgeContents t={t} badge={badge} shared={shared} busy={busy} onChange={onChange} />}
    </Stack>
  )
}

function BadgeContents({ t, badge, shared, busy, onChange }: ShareProps & { t: Copy }) {
  return (
    <Box xcss={pointStyles}>
      <Stack space="space.100">
        {!shared && <Text as="p" color="color.text.subtle">{t.share.offer}</Text>}
        <Text weight="bold">{badge.name}</Text>
        <Text as="p">{badge.message}</Text>
        <Text size="small" color="color.text.subtle">{t.share.private} {shared && t.share.refresh}</Text>
        {!shared && <Inline><Button appearance="primary" isLoading={busy} onClick={() => onChange(true)}>{t.share.button}</Button></Inline>}
      </Stack>
    </Box>
  )
}

type SummaryProps = FeedbackProps & ContributionProps & {
  heading?: Ref<HTMLHeadingElement>
  t: Copy
  summary: Summary
  prUrl: string | null
  confirming: boolean
  share: ShareProps | null
  problem?: ReactNode
  onOpen: (url: string) => void
  onStartOver: () => void
  onConfirm: () => void
  onCancel: () => void
}

type Points = FeedbackProps & Pick<SummaryProps, 'share' | 't' | 'prUrl' | 'onOpen' | 'summary'> & { items: SummaryItem[] }

function PointList({ t, items, prUrl, onOpen, share, onFeedback, saving, summary }: Points) {
  if (!items.length) return null
  const unassessed = summary.unassessed === true
  return (
    <Stack as="ul" space="space.100" xcss={listStyles} aria-label={t.points}>
      {items.map(item => <SummaryPoint saving={saving} onFeedback={share?.shared || unassessed ? undefined : onFeedback} key={item.questionId} t={t} item={item} prUrl={prUrl} onOpen={onOpen} unassessed={unassessed} />)}
    </Stack>
  )
}

function SummaryHeader({ t, summary, heading }: Pick<SummaryProps, 't' | 'summary' | 'heading'>) {
  return (
    <Stack space="space.100">
      <div className="def-row">
        <div className="def-title">
          <span className="def-mark"><Wave /></span>
          <h3 className="def-heading" ref={heading} tabIndex={-1}>{t.summaryTitle}</h3>
          <span className="def-label def-muted"><LockIcon size="small" label="" />{t.privateLabel}</span>
        </div>
        <div className="def-label" role="status">
          <Text color="color.text.subtle">{t.topicCount(summary.items.length)}</Text>
        </div>
      </div>
      {summary.overall && (summary.unassessed || !summary.items.some(i => i.disputed || i.status === 'not_discussed')) && <Text as="p">{formatCode(summary.overall)}</Text>}
      {summary.items.length > 0 && <Text size="small" color="color.text.subtle">{summary.unassessed ? t.unassessedNote : t.summaryNote}</Text>}
    </Stack>
  )
}

function Usefulness({ summary, onFeedback, saving }: SummaryProps) {
  if (!onFeedback || !summary.items.length) return null
  return (
    <Inline space="space.075" alignBlock="center" shouldWrap>
      <Text color="color.text.subtle">Was this useful?</Text>
      {[true, false].map(useful => (
        <Button key={String(useful)} spacing="compact" isSelected={summary.useful === useful}
          isDisabled={saving} onClick={() => onFeedback({ useful })}>{useful ? 'Yes' : 'No'}</Button>
      ))}
      {summary.useful !== undefined && <span role="status">Saved privately</span>}
    </Inline>
  )
}

function SummaryDetails({ props, groups }: { props: SummaryProps; groups: ReturnType<typeof groupPoints> }) {
  const { t, confirming, share, onStartOver, onConfirm, onCancel } = props
  return (
    <Stack space="space.150">
      <PointList {...props} items={[...groups.recheck, ...groups.not_discussed]} />
      {groups.clear.length > 0 && (
        <details>
          <summary>{t.understood(groups.clear.length)}</summary>
          <PointList {...props} items={groups.clear} />
        </details>
      )}
      <PointList {...props} items={props.summary.items.filter(i => i.disputed)} />
      <Usefulness {...props} />
      <TeamChoice key={JSON.stringify(props.signals)} {...props} />
      {confirming ? (
        <ConfirmStartOver t={t} message={t.confirmSummary} onConfirm={onConfirm} onCancel={onCancel} />
      ) : (
        <MoreOptions t={t}><Button isDisabled={props.saving || share?.busy} onClick={onStartOver}>{t.startOver}</Button></MoreOptions>
      )}
    </Stack>
  )
}

export function SummaryView(props: SummaryProps) {
  const { t, summary, share, problem } = props
  const [showBadge, setShowBadge] = useState(false)
  const preview = Boolean(share && showBadge)
  const groups = groupPoints(summary.items.filter(i => !i.disputed))
  return (
    <Stack space="space.150">
      {!preview && <SummaryHeader heading={props.heading} t={t} summary={summary} />}
      {problem}
      <div hidden={preview}><SummaryDetails props={props} groups={groups} /></div>
      {share && !props.confirming && <ShareBadge t={t} {...share} preview={preview} onToggle={() => setShowBadge(!preview)} />}
    </Stack>
  )
}

type NoticeProps = { message: Message; appearance: 'information' | 'warning' | 'error'; action?: { label: string; onClick: () => void } }

type ProblemProps = { t: Copy; code: ProblemCode; onRetry?: () => void; onStartOver: () => void }

/** What went wrong, and the one action that can fix it. */
export function ProblemNotice({ t, code, onRetry, onStartOver }: ProblemProps) {
  const action =
    code === 'session_lost'
      ? { label: t.startOver, onClick: onStartOver }
      : onRetry && code !== 'not_in_pr' && code !== 'limit'
        ? { label: t.tryAgain, onClick: onRetry }
        : undefined
  return <Notice appearance={code === 'unexpected' ? 'error' : 'warning'} message={t.problems[code]} action={action} />
}

/** A problem, what it means and what to do next. */
export const Notice = ({ message, appearance, action }: NoticeProps) => (
  <SectionMessage
    appearance={appearance}
    title={message.title}
    actions={action ? <SectionMessageAction onClick={action.onClick}>{action.label}</SectionMessageAction> : undefined}
  >
    <Text as="p">{message.body}</Text>
  </SectionMessage>
)
