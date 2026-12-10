// What the panel shows, state by state, as pure components built from the
// Atlassian Design System (see docs/DESIGN.md). The panel sits under its
// "Defendable" heading in the pull request overview: content starts flush
// left, like the "Description" text above it, with no frame of its own.
import { type KeyboardEvent, type ReactNode } from 'react'
import Button from '@atlaskit/button/new'
import { ButtonGroup } from '@atlaskit/button'
import SectionMessage, { SectionMessageAction } from '@atlaskit/section-message'
import Lozenge from '@atlaskit/lozenge'
import Spinner from '@atlaskit/spinner'
import TextArea from '@atlaskit/textarea'
import Heading from '@atlaskit/heading'
import Link from '@atlaskit/link'
import { HelperMessage, Label } from '@atlaskit/form'
import { Box, Inline, Stack, Text, xcss } from '@atlaskit/primitives'
import { token } from '@atlaskit/tokens'
import MicrophoneIcon from '@atlaskit/icon/core/microphone'
import AiSparkleIcon from '@atlaskit/icon/core/ai-sparkle'
import CheckCircleIcon from '@atlaskit/icon/core/check-circle'
import type { Copy, Message } from './copy'
import { byPriority, diffLink } from './summary'
import type { VoiceState } from './interview'
import type { BadgePreview, ProblemCode, Status, Summary, SummaryItem } from '../src/types'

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
  <Box xcss={panelStyles}>
    <Stack space="space.200">{children}</Stack>
  </Box>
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

type IntroProps = { t: Copy; canListen: boolean; preparing: boolean; onStart: () => void }

export function Intro({ t, canListen, preparing, onStart }: IntroProps) {
  return (
    <Stack space="space.200">
      <Text as="p">{t.intro}</Text>
      {!canListen && (
        <Text as="p" color="color.text.subtle">
          {t.noVoice}
        </Text>
      )}
      {preparing ? (
        <Waiting text={t.preparing} hint={t.waitHint} />
      ) : (
        <Box>
          <Button appearance="primary" iconBefore={canListen ? MicrophoneIcon : undefined} onClick={onStart}>
            {t.start}
          </Button>
        </Box>
      )}
      <Text as="p" size="small" color="color.text.subtlest">
        {canListen ? `${t.privacy} ${t.voiceNote}` : t.privacy}
      </Text>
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
  return <Lozenge appearance={VOICE_LOZENGE[voice]}>{t.status[voice]}</Lozenge>
}

type QuestionProps = { t: Copy; progress: string; voice: VoiceState; thinking: boolean; lead?: string; text: string }

/** The interviewer's turn: progress and status above, its lead-in, then the question. */
export function Question({ t, progress, voice, thinking, lead, text }: QuestionProps) {
  return (
    <Stack space="space.100">
      <Inline spread="space-between" alignBlock="center" space="space.100">
        <Inline space="space.075" alignBlock="center">
          {sparkle}
          <Text size="small" color="color.text.subtle">
            {progress}
          </Text>
        </Inline>
        <VoiceStatus t={t} voice={voice} thinking={thinking} />
      </Inline>
      <Stack space="space.050">
        {lead && (
          <Text as="p" color="color.text.subtle">
            {lead}
          </Text>
        )}
        <Text as="p" size="large">
          {text}
        </Text>
      </Stack>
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

type ConversationProps = {
  t: Copy
  progress: string
  voice: VoiceState
  thinking: boolean
  lead?: string
  question: string
  draft: string
  help: string
  canListen: boolean
  /** the microphone was refused: the answer is typed */
  blocked: boolean
  confirming: boolean
  notice?: ReactNode
  onDraft: (value: string) => void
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
    <Question t={props.t} progress={props.progress} voice={props.voice} thinking={props.thinking} lead={props.lead} text={props.question} />
    <Answer {...props} />
    {props.notice}
    {props.confirming ? (
      <ConfirmStartOver t={props.t} message={props.t.confirmConversation} onConfirm={props.onConfirm} onCancel={props.onCancel} />
    ) : (
      <AnswerActions {...props} />
    )}
  </Stack>
)

/** The answer as it is heard or typed, and what the person can do now. */
function Answer({ t, draft, thinking, canListen, blocked, help, onDraft, onSend }: ConversationProps) {
  const sendOnShortcut = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      onSend()
    }
  }
  return (
    <Stack space="space.050">
      <Label htmlFor={ANSWER_ID}>{t.answer}</Label>
      <TextArea
        id={ANSWER_ID}
        aria-describedby={HELP_ID}
        resize="smart"
        minimumRows={3}
        maxHeight="240px"
        value={draft}
        isReadOnly={thinking}
        placeholder={canListen && !blocked ? t.placeholder.voice : t.placeholder.typing}
        onChange={(event) => onDraft(event.currentTarget.value)}
        onKeyDown={sendOnShortcut}
      />
      <div id={HELP_ID} aria-live="polite">
        <HelperMessage>{help}</HelperMessage>
      </div>
    </Stack>
  )
}

function AnswerActions({ t, voice, thinking, draft, canListen, onSend, onPause, onResume, onRepeat, onStartOver }: ConversationProps) {
  const paused = voice === 'paused' || voice === 'idle'
  // One primary action: Resume while nothing is written and the mic is off, Send otherwise.
  const resumeFirst = canListen && paused && !draft.trim()
  return (
    <Inline spread="space-between" alignBlock="center" shouldWrap rowSpace="space.100">
      <ButtonGroup label={t.actions}>
        <Button appearance={resumeFirst ? 'default' : 'primary'} onClick={onSend} isDisabled={thinking || !draft.trim()}>
          {t.send}
        </Button>
        {canListen &&
          (paused ? (
            <Button appearance={resumeFirst ? 'primary' : 'default'} iconBefore={MicrophoneIcon} onClick={onResume} isDisabled={thinking}>
              {t.resume}
            </Button>
          ) : (
            <Button onClick={onPause} isDisabled={thinking}>
              {t.pause}
            </Button>
          ))}
        <Button onClick={onRepeat} isDisabled={thinking}>
          {t.repeat}
        </Button>
      </ButtonGroup>
      <Button onClick={onStartOver} isDisabled={thinking}>
        {t.startOver}
      </Button>
    </Inline>
  )
}

/** While the summary is being written (the closing words are only spoken). */
export const Writing = ({ t }: { t: Copy }) => <Waiting text={t.writing} hint={t.waitHint} />

const STATUS_LOZENGE: Record<Status, 'moved' | 'default' | 'success'> = { recheck: 'moved', not_discussed: 'default', clear: 'success' }

type PointProps = { t: Copy; item: SummaryItem; prUrl: string | null; onOpen: (url: string) => void }

function SummaryPoint({ t, item, prUrl, onOpen }: PointProps) {
  const place = item.line ? `${item.file}:${item.line}` : item.file
  const link = diffLink(prUrl, item.file, item.line)
  return (
    <Box as="li" xcss={pointStyles}>
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Lozenge appearance={STATUS_LOZENGE[item.status]}>{t.statuses[item.status]}</Lozenge>
          <Text weight="medium">{item.topic}</Text>
        </Inline>
        {link ? (
          <Link
            href={link}
            onClick={(event) => {
              event.preventDefault()
              onOpen(link)
            }}
          >
            {place}
          </Link>
        ) : (
          <Text color="color.text.subtle">{place}</Text>
        )}
        {item.note && <Text as="p">{item.note}</Text>}
        {item.quote && (
          <Box xcss={quoteStyles}>
            <Text as="p" color="color.text.subtle">
              {t.quote(item.quote)}
            </Text>
          </Box>
        )}
      </Stack>
    </Box>
  )
}

type ShareProps = { badge: BadgePreview; shared: boolean; busy: boolean; onChange: (shared: boolean) => void }

/** The author's choice to show reviewers their badge, with the badge itself word for word. */
function ShareBadge({ t, badge, shared, busy, onChange }: ShareProps & { t: Copy }) {
  return (
    <Stack space="space.100">
      <Heading size="xxsmall" as="h4">
        {t.share.title}
      </Heading>
      <Text as="p" role="status">
        {shared ? t.share.shared : t.share.offer}
      </Text>
      <Box xcss={pointStyles}>
        <Stack space="space.050">
          <Inline space="space.075" alignBlock="center">
            <CheckCircleIcon label="" color={token('color.icon.success')} size="small" />
            <Text weight="bold">{badge.name}</Text>
          </Inline>
          <Text as="p">{badge.message}</Text>
        </Stack>
      </Box>
      <Text size="small" color="color.text.subtlest">
        {shared ? `${t.share.private} ${t.share.refresh}` : t.share.private}
      </Text>
      <Inline>
        <Button appearance={shared ? 'default' : 'primary'} isLoading={busy} onClick={() => onChange(!shared)}>
          {shared ? t.share.stop : t.share.button}
        </Button>
      </Inline>
    </Stack>
  )
}

type SummaryProps = {
  t: Copy
  summary: Summary
  prUrl: string | null
  confirming: boolean
  share: ShareProps | null
  onOpen: (url: string) => void
  onStartOver: () => void
  onConfirm: () => void
  onCancel: () => void
}

export function SummaryView({ t, summary, prUrl, confirming, share, onOpen, onStartOver, onConfirm, onCancel }: SummaryProps) {
  return (
    <Stack space="space.200">
      <Stack space="space.050">
        <Inline space="space.075" alignBlock="center">
          {sparkle}
          <Heading size="xsmall" as="h3">
            {t.summaryTitle}
          </Heading>
        </Inline>
        <Text size="small" color="color.text.subtlest">
          {t.summaryNote}
        </Text>
      </Stack>
      {summary.overall && <Text as="p">{summary.overall}</Text>}
      <Stack as="ul" space="space.100" xcss={listStyles} aria-label={t.points}>
        {byPriority(summary.items).map((item) => (
          <SummaryPoint key={item.questionId} t={t} item={item} prUrl={prUrl} onOpen={onOpen} />
        ))}
      </Stack>
      {share && <ShareBadge t={t} {...share} />}
      {confirming ? (
        <ConfirmStartOver t={t} message={t.confirmSummary} onConfirm={onConfirm} onCancel={onCancel} />
      ) : (
        <Inline>
          <Button onClick={onStartOver}>
            {t.startOver}
          </Button>
        </Inline>
      )}
    </Stack>
  )
}

type NoticeProps = { message: Message; appearance: 'warning' | 'error'; action?: { label: string; onClick: () => void } }

type ProblemProps = { t: Copy; code: ProblemCode; onRetry?: () => void; onStartOver: () => void }

/** What went wrong, and the one action that can fix it. */
export function ProblemNotice({ t, code, onRetry, onStartOver }: ProblemProps) {
  const action =
    code === 'session_lost'
      ? { label: t.startOver, onClick: onStartOver }
      : onRetry && code !== 'not_in_pr'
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
