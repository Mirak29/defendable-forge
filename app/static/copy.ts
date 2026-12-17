// Every word the panel shows. Atlassian content rules: sentence case, short
// imperative buttons, no "please", no exclamation marks.
import { unfinishedDays, summaryDays } from '../src/store'
import type { ProblemCode, Status } from '../src/types'

export type Message = { title: string; body: string }

export type Copy = {
  unsent: string
  partial: Message
  noBadge: Message
  loading: string
  intro: string
  duration: string
  steps: string[]
  followUp: string
  openDiff: string
  retryMic: string
  topicCount: (total: number) => string
  understood: (count: number) => string
  backToSummary: string
  preview: string
  seeShared: string
  privateLabel: string
  privacy: string
  voiceNote: string
  noVoice: string
  typeStart: string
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
    manual: (key: string) => string
    noVoice: (key: string) => string
  }
  actions: string
  skip: string
  hint: string
  finish: string
  send: string
  pause: string
  resume: string
  repeat: string
  startOver: string
  moreOptions: string
  cancel: string
  tryAgain: string
  confirmConversation: string
  confirmSummary: string
  writing: string
  summaryTitle: string
  summaryNote: string
  unassessedNote: string
  yourAnswer: string
  points: string
  share: { title: string; offer: string; shared: string; private: string; refresh: string; button: string; stop: string }
  quote: (words: string) => string
  statuses: Record<Status, string>
  problems: Record<ProblemCode, Message>
  mic: { timeout: Message; blocked: Message; missing: Message; network: Message; language: Message; other: Message }
}

export const COPY: Copy = {
  unsent: 'Unsent answer to the previous question',
  partial: { title: 'Partial review', body: 'Questions cover the first 60,000 characters of this diff.' },
  noBadge: { title: 'No shared insights', body: 'The author has not shared what they explored for this commit. Their answers stay private.' },
  loading: 'Loading',
  intro: 'See what you might have missed',
  duration: '~1 min per topic',
  steps: ['When you start, AI reads the diff', 'Explore a question', 'Keep useful insights'],
  followUp: 'Let’s go deeper',
  openDiff: 'Open in a new tab',
  retryMic: 'Retry voice',
  topicCount: total => `${total} ${total === 1 ? 'topic' : 'topics'}`,
  understood: count => `What went well · ${count}`,
  backToSummary: 'Back to summary',
  preview: 'Preview badge',
  seeShared: 'View shared badge',
  privateLabel: 'Private',
  privacy: `Your answers stay private. Unfinished reflections expire after ${unfinishedDays} days. Sharing a badge is optional.`,
  voiceNote: 'Voice uses your browser’s speech service.',
  noVoice: 'Use the keyboard here. Voice is optional in supported browsers.',
  start: 'Explore by voice',
  typeStart: 'Explore by typing',
  preparing: 'Reading your pull request…',
  waitHint: 'This may take a moment. You can return to this panel.',
  progress: (asked, total) => `Topic ${asked} of ${total}`,
  status: { speaking: 'Speaking', listening: 'Listening', paused: 'Paused', thinking: 'Thinking…' },
  answer: 'Your answer',
  placeholder: { voice: 'Speak or type your answer', typing: 'Type your answer' },
  help: {
    speaking: 'Listen to the question. Defendable starts listening when it ends.',
    listening: 'Speak your answer. Defendable moves on when you stop talking.',
    silent: 'Take your time. If you’re not sure, say so and Defendable moves on.',
    paused: 'Type your answer, or select Resume to speak.',
    thinking: 'Defendable is reading your answer.',
    typed: (key) => `Select Continue or press ${key} when you’re done.`,
    manual: (key) => `Take your time, then select Continue or press ${key} when you’re done.`,
    noVoice: (key) => `Type your answer, then select Continue or press ${key}.`,
  },
  actions: 'Answer actions',
  skip: 'Skip',
  hint: 'Get a hint',
  finish: 'Finish for now',
  send: 'Continue',
  pause: 'Pause',
  resume: 'Resume',
  repeat: 'Repeat',
  startOver: 'Start a new reflection',
  moreOptions: 'More options',
  cancel: 'Cancel',
  tryAgain: 'Try again',
  confirmConversation: 'Start a new reflection? Your answers so far will be deleted.',
  confirmSummary: 'Start a new reflection? This deletes your answers and summary and removes any shared badge and team contribution.',
  writing: 'Writing your summary…',
  summaryTitle: 'Your discoveries',
  summaryNote: `Check AI notes against the code. This reflection and its badge expire ${summaryDays} days after your last change.`,
  unassessedNote: `This reflection expires ${summaryDays} days after your last change.`,
  yourAnswer: 'Your answer',
  points: 'Points of your summary',
  share: {
    title: 'Share with reviewers',
    offer: 'Everyone with access to this pull request will see only this badge.',
    shared: 'Badge shared with reviewers',
    private: 'Answers, notes and feedback stay private. Team contributions are separate.',
    refresh: 'This panel refreshes every 15 seconds.',
    button: 'Share insights',
    stop: 'Stop sharing',
  },
  quote: (words) => `“${words}”`,
  statuses: { recheck: 'Worth exploring', not_discussed: 'Learning note', clear: 'What went well' },
  problems: {
    limit: { title: 'Daily AI limit reached', body: 'New reflections can start again after midnight UTC. Your saved reflections and the sample PR stay available.' },
    access: { title: 'Access needed', body: 'Check your Bitbucket access to this repository and pull request.' },
    rate_limit: { title: 'Bitbucket is busy', body: 'Wait a minute and try again.' },
    unavailable: { title: 'Changes unavailable', body: 'Bitbucket could not return this change. Try again later.' },
    unsupported: { title: 'No readable text changes', body: 'Try a pull request with a text diff.' },
    too_long: { title: 'Answer too long', body: 'Shorten your answer to 4,000 characters before sending.' },
    conflict: { title: 'This conversation changed', body: 'Review the latest changes before trying again.' },
    outdated: { title: 'Changes have moved on', body: 'This session belongs to an earlier or unverified commit. Start a new reflection to explain the current code.' },
    unexpected: { title: 'Defendable couldn’t respond', body: 'Something went wrong on our side. Try again in a moment.' },
    no_changes: { title: 'Nothing to explain yet', body: 'This pull request has no changes. Push a commit, then try again.' },
    not_in_pr: { title: 'Pull request not found', body: 'Open Defendable from a pull request, signed in to Bitbucket.' },
    session_lost: { title: 'Conversation expired', body: 'Start a new reflection to explain this pull request again.' },
  },
  mic: {
    timeout: { title: 'Microphone access pending', body: 'Continue by typing. Once you allow microphone access, select Retry voice.' },
    blocked: {
      title: 'Microphone blocked',
      body: 'Continue by typing. To use voice, allow microphone access in your browser and select Retry voice.',
    },
    missing: { title: 'No microphone found', body: 'Continue by typing, or connect a microphone and select Retry voice.' },
    network: {
      title: 'Speech recognition unavailable',
      body: 'Continue by typing. You can retry voice when the speech service is available.',
    },
    language: { title: 'Language not supported', body: 'Your browser can’t recognize speech in this language. Type your answer instead.' },
    other: { title: 'Voice input stopped', body: 'Continue by typing or select Retry voice.' },
  },
}

/** The speech error codes of a microphone the person or the browser refused. */
export const isRefused = (code: string) => code === 'not-allowed' || code === 'service-not-allowed'

/** What to tell the person when speech recognition fails with this error code. */
export function micProblemOf(code: string, mic: Copy['mic']): Message {
  if (code === 'timeout') return mic.timeout
  if (isRefused(code)) return mic.blocked
  if (code === 'audio-capture') return mic.missing
  if (code === 'network') return mic.network
  if (code === 'language-not-supported') return mic.language
  return mic.other
}

/** The keyboard shortcut that sends a typed answer, as this platform writes it. */
export const shortcutKey = (platform: string) => (/mac/i.test(platform) ? '⌘+Enter' : 'Ctrl+Enter')
