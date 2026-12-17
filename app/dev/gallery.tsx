// Every state of the panel on one page, inside a copy of the Bitbucket
// section around it (measured on bitbucket.org: 721 px wide, content flush
// with the "Defendable" heading, chevron in a 24 px gutter). Not deployed:
// run the "gallery" launch configuration, then open /dev/gallery.html,
// with ?theme=dark for the dark theme.
import '@atlaskit/css-reset'
import { createRoot } from 'react-dom/client'
import type { ReactNode } from 'react'
import { setGlobalTheme } from '@atlaskit/tokens/set-global-theme'
import { Box, Stack, Text, xcss } from '@atlaskit/primitives'
import ChevronDownIcon from '@atlaskit/icon/core/chevron-down'
import { COPY, micProblemOf } from '../static/copy'
import { Conversation, Intro, Notice, Panel, SummaryView, Writing } from '../static/views'
import type { Summary } from '../src/types'

const params = new URLSearchParams(location.search)
const dark = params.get('theme') === 'dark'
const t = COPY
const noop = () => {}

const SAMPLE = {
    opening: "Let's go through your pull request. There are no wrong answers, and only you will see this.",
    q1: 'Your description says shipping is retried five times with backoff. What does the webhook answer the payment provider while those retries run?',
    reaction: 'Got it.',
    q2: 'Two deliveries of the same event arrive a few milliseconds apart. Walk me through what happens.',
    draft: 'So the webhook waits for the retries to finish, and then it answers two hundred once shipping',
    overall: 'You know the retry path well. Re-read how the webhook answers while it retries, and how two close deliveries are handled.',
}

const summary: Summary = {
  overall: SAMPLE.overall,
  items: [
    {
      questionId: 'q3',
      topic: 'Partial refunds',
      file: 'src/payments/webhook.ts',
      line: 41,
      status: 'not_discussed',
      note: 'You didn’t get to this one. Re-read how the amount is updated.',
      quote: '',
    },
    {
      questionId: 'q1',
      topic: 'Answer while retrying',
      file: 'src/payments/webhook.ts',
      line: 20,
      status: 'recheck',
      note: 'The webhook waits for every retry before it answers, which can take longer than the 5 seconds CONTRIBUTING.md allows.',
      quote: SAMPLE.draft,
    },
    {
      questionId: 'q2',
      topic: 'Duplicate events',
      file: 'src/payments/webhook.ts',
      line: 9,
      status: 'clear',
      note: 'You explained how the event id stops a second run.',
      quote: 'we keep the ids we have already seen',
    },
  ],
}

const pageStyles = xcss({ backgroundColor: 'elevation.surface', padding: 'space.150', minHeight: '100vh' })
const sectionStyles = xcss({ maxWidth: '745px', width: '100%', paddingInlineStart: 'space.300', position: 'relative' })
const frameStyles = xcss({ width: '100%', marginBlockStart: 'space.100', outline: '1px dashed', outlineColor: 'color.border', outlineOffset: 'space.0' })
const gutterStyles = xcss({ position: 'absolute', insetInlineStart: 'space.0', insetBlockStart: 'space.050' })
const captionStyles = xcss({ marginBlockEnd: 'space.100' })

// A collapsible section as Bitbucket draws it: chevron in the gutter, heading, content.
function Section({ title, caption, children }: { title: string; caption?: string; children: ReactNode }) {
  return (
    <Box>
      {caption && (
        <Box xcss={captionStyles}>
          <Text size="small" color="color.text.subtlest">
            {caption}
          </Text>
        </Box>
      )}
      <Box xcss={sectionStyles}>
        <Box xcss={gutterStyles}>
          <ChevronDownIcon label="" size="small" color="currentColor" />
        </Box>
        <Box paddingBlock="space.025">
          <h2 style={{ font: 'var(--ds-font-heading-xsmall)', margin: 0, color: 'var(--ds-text)' }}>{title}</h2>
        </Box>
        <Box xcss={frameStyles}>{children}</Box>
      </Box>
    </Box>
  )
}

const conversation = {
  t,
  asked: 1, total: 4,
  prUrl: 'https://bitbucket.org/ws/repo/pull-requests/1',
  location: { file: 'src/payments/webhook.ts', line: 20 },
  onOpen: noop,
  lead: SAMPLE.opening,
  question: SAMPLE.q1,
  draft: '',
  canListen: true,
  blocked: false,
  confirming: false,
  thinking: false,
  onDraft: noop,
  onSend: noop,
  onPause: noop,
  onResume: noop,
  onRepeat: noop,
  onStartOver: noop,
  onConfirm: noop,
  onCancel: noop,
}

// The panel header, as the manifest sets it.
const PANEL_TITLE = 'Defendable: explain before you merge'

const states: [string, ReactNode][] = [
  ['Intro', <Intro t={t} canListen preparing={false} onStart={noop} />],
  ['Intro, reading the pull request', <Intro t={t} canListen preparing onStart={noop} />],
  ['Speaking the first question', <Conversation {...conversation} voice="speaking" help={t.help.speaking} />],
  [
    'Listening, live transcript',
    <Conversation {...conversation} lead={SAMPLE.reaction} question={SAMPLE.q2} asked={2} voice="listening" draft={SAMPLE.draft} help={t.help.listening} />,
  ],
  [
    'Thinking',
    <Conversation {...conversation} lead={SAMPLE.reaction} question={SAMPLE.q2} asked={2} voice="paused" thinking draft={SAMPLE.draft} help={t.help.thinking} />,
  ],
  [
    'Paused, microphone blocked',
    <Conversation
      {...conversation}
      voice="paused"
      blocked
      help={t.help.noVoice('Ctrl+Enter')}
      notice={<Notice appearance="warning" message={micProblemOf('not-allowed', t.mic)} />}
    />,
  ],
  ['Silence, start over asked', <Conversation {...conversation} voice="listening" help={t.help.silent} confirming />],
  ['Typing in a browser without voice', <Conversation {...conversation} canListen={false} voice="idle" draft="It answers 200 right away" help={t.help.noVoice('Ctrl+Enter')} />],
  ['Writing the summary', <Writing t={t} />],
  ['Summary', <SummaryView t={t} summary={summary} prUrl="https://bitbucket.org/ws/repo/pull-requests/1" confirming={false} share={{ badge: { name: 'Explained by the author', message: 'Explained on commit 9dce2f9. Worth a look: Money rule for refunds (src/payments/webhook.ts:26), Personal data in logs (src/payments/webhook.ts:15).' }, shared: false, busy: false, onChange: noop }} onOpen={noop} onStartOver={noop} onConfirm={noop} onCancel={noop} />],
  ['Summary without AI', <SummaryView t={t} summary={{ unassessed: true, overall: 'AI could not review your answers this time. Here is what you said on each topic, for you to look back on.', items: summary.items.slice(0, 2).map(i => ({ ...i, status: 'recheck', note: '', quote: 'It retries until the provider deadline, then gives up.' })) }} prUrl="https://bitbucket.org/ws/repo/pull-requests/1" confirming={false} share={null} onOpen={noop} onFeedback={noop} onStartOver={noop} onConfirm={noop} onCancel={noop} />],
  ['Summary, shared with reviewers', <SummaryView t={t} summary={summary} prUrl="https://bitbucket.org/ws/repo/pull-requests/1" confirming={false} share={{ badge: { name: 'Explained by the author', message: 'Explained on commit 9dce2f9. Worth a look: Money rule for refunds (src/payments/webhook.ts:26), Personal data in logs (src/payments/webhook.ts:15).' }, shared: true, busy: false, onChange: noop }} onOpen={noop} onStartOver={noop} onConfirm={noop} onCancel={noop} />],
  [
    'Error',
    <>
      <Intro t={t} canListen preparing={false} onStart={noop} />
      <Notice appearance="error" message={t.problems.unexpected} action={{ label: t.tryAgain, onClick: noop }} />
    </>,
  ],
]

function Gallery() {
  const only = params.get('state')
  // ?shift=<px> slides the page left, to read the right half at 1:1 in a narrow preview.
  const shift = Number(params.get('shift') ?? 0)
  return (
    <Box xcss={pageStyles} style={{ marginInlineStart: -shift }}>
      <Stack space="space.500">
        <Section title="Description">
          <p style={{ font: 'var(--ds-font-body)', lineHeight: '24px', margin: 0, color: 'var(--ds-text)' }}>
            This PR makes the payment webhook more robust. Shipping requests are retried with exponential backoff (5 attempts), so a temporary
            fulfillment outage no longer loses an order.
          </p>
        </Section>
        {states.map(([caption, view], index) =>
          only === null || String(index) === only ? (
            <Section key={index} title={PANEL_TITLE} caption={`${index}. ${caption}`}>
              <Panel>{view}</Panel>
            </Section>
          ) : null,
        )}
      </Stack>
    </Box>
  )
}

void setGlobalTheme({ colorMode: dark ? 'dark' : 'light', light: 'light', dark: 'dark', shape: 'shape', spacing: 'spacing', typography: 'typography' }).then(() => {
  const root = document.getElementById('app')
  if (root) createRoot(root).render(<Gallery />)
})
