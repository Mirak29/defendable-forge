// Every word the panel shows. Atlassian content rules: sentence case, short
// imperative buttons, no "please", no exclamation marks.
import type { ProblemCode, Status } from '../src/types'

export type Message = { title: string; body: string }

export type Copy = {
  loading: string
  intro: string
  privacy: string
  voiceNote: string
  noVoice: string
  start: string
  preparing: string
  waitHint: string
  progress: (asked: number, total: number) => string
  status: { speaking: string; listening: string; paused: string; thinking: string }
  answer: string
  placeholder: { voice: string; typing: string }
  help: {
    speaking: string
    listening: string
    silent: string
    paused: string
    thinking: string
    typed: (key: string) => string
    noVoice: (key: string) => string
  }
  actions: string
  send: string
  pause: string
  resume: string
  repeat: string
  startOver: string
  cancel: string
  tryAgain: string
  confirmConversation: string
  confirmSummary: string
  writing: string
  summaryTitle: string
  summaryNote: string
  points: string
  share: { title: string; offer: string; shared: string; private: string; refresh: string; button: string; stop: string }
  quote: (words: string) => string
  statuses: Record<Status, string>
  problems: Record<ProblemCode, Message>
  mic: { blocked: Message; missing: Message; network: Message; language: Message; other: Message }
}

export const COPY: Copy = {
  loading: 'Loading',
  intro: 'Answer some questions about your changes, out loud, in a few minutes. Then get a private summary of what to re-check.',
  privacy: 'Only you can see your answers and the summary.',
  voiceNote: 'Your browser’s speech service transcribes your voice.',
  noVoice: 'Voice answers need Chrome or Edge. In this browser, you type your answers.',
  start: 'Explain my changes',
  preparing: 'Reading your pull request…',
  waitHint: 'This can take up to 30 seconds.',
  progress: (asked, total) => `Question ${asked} of ${total}`,
  status: { speaking: 'Speaking', listening: 'Listening', paused: 'Paused', thinking: 'Thinking…' },
  answer: 'Your answer',
  placeholder: { voice: 'Speak or type your answer', typing: 'Type your answer' },
  help: {
    speaking: 'Listen to the question. Defendable starts listening when it ends.',
    listening: 'Speak your answer. Defendable moves on when you stop talking.',
    silent: 'Take your time. If you’re not sure, say so and Defendable moves on.',
    paused: 'Type your answer, or select Resume to speak.',
    thinking: 'Defendable is reading your answer.',
    typed: (key) => `Select Send or press ${key} when you’re done.`,
    noVoice: (key) => `Type your answer, then select Send or press ${key}.`,
  },
  actions: 'Answer actions',
  send: 'Send',
  pause: 'Pause',
  resume: 'Resume',
  repeat: 'Repeat',
  startOver: 'Start over',
  cancel: 'Cancel',
  tryAgain: 'Try again',
  confirmConversation: 'Start over? Your answers so far will be deleted.',
  confirmSummary: 'Start over? This summary will be deleted.',
  writing: 'Writing your summary…',
  summaryTitle: 'Your summary',
  summaryNote: 'Only you can see this. AI wrote it from your answers, so check it.',
  points: 'Points of your summary',
  share: {
    title: 'Tell your reviewers (optional)',
    offer: 'Reviewers will see this in the merge checks of this pull request:',
    shared: 'Reviewers now see this in the merge checks of this pull request:',
    private: 'Your answers and notes stay private.',
    refresh: 'If the check still says Not explained yet, open it in the merge checks and re-run it.',
    button: 'Show to reviewers',
    stop: 'Stop showing',
  },
  quote: (words) => `“${words}”`,
  statuses: { recheck: 'Revisit', not_discussed: 'Not discussed', clear: 'Clear' },
  problems: {
    unexpected: { title: 'Defendable couldn’t respond', body: 'Something went wrong on our side. Try again in a moment.' },
    no_changes: { title: 'Nothing to explain yet', body: 'This pull request has no changes. Push a commit, then try again.' },
    not_in_pr: { title: 'Pull request not found', body: 'Open Defendable from a pull request, signed in to Bitbucket.' },
    session_lost: { title: 'Conversation expired', body: 'Start over to explain this pull request again.' },
  },
  mic: {
    blocked: {
      title: 'Microphone blocked',
      body: 'Allow the microphone for this page in your browser’s site settings, then select Resume. You can also type your answer.',
    },
    missing: { title: 'No microphone found', body: 'Connect a microphone, then select Resume. You can also type your answer.' },
    network: {
      title: 'Speech recognition unavailable',
      body: 'Your browser couldn’t reach its speech service. Select Resume to try again, or type your answer.',
    },
    language: { title: 'Language not supported', body: 'Your browser can’t recognize speech in this language. Type your answer instead.' },
    other: { title: 'Voice input stopped', body: 'Select Resume to try again, or type your answer.' },
  },
}

/** The speech error codes of a microphone the person or the browser refused. */
export const isRefused = (code: string) => code === 'not-allowed' || code === 'service-not-allowed'

/** What to tell the person when speech recognition fails with this error code. */
export function micProblemOf(code: string, mic: Copy['mic']): Message {
  if (isRefused(code)) return mic.blocked
  if (code === 'audio-capture') return mic.missing
  if (code === 'network') return mic.network
  if (code === 'language-not-supported') return mic.language
  return mic.other
}

/** The keyboard shortcut that sends a typed answer, as this platform writes it. */
export const shortcutKey = (platform: string) => (/mac/i.test(platform) ? '⌘+Enter' : 'Ctrl+Enter')
