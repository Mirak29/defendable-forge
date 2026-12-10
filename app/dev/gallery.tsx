// Every state of the panel on one page, inside a copy of the Bitbucket
// section around it (measured on bitbucket.org: 721 px wide, content flush
// with the "Defendable" heading, chevron in a 24 px gutter). Not deployed:
// run the "gallery" launch configuration, then open /dev/gallery.html,
// with ?theme=dark for the dark theme and ?lang=fr for French.
import '@atlaskit/css-reset'
import { createRoot } from 'react-dom/client'
import type { ReactNode } from 'react'
import { setGlobalTheme } from '@atlaskit/tokens/set-global-theme'
import { Box, Stack, Text, xcss } from '@atlaskit/primitives'
import ChevronDownIcon from '@atlaskit/icon/core/chevron-down'
import { COPY, micProblemOf } from '../static/copy'
import { Conversation, Intro, Notice, Panel, SummaryView, Writing } from '../static/views'
import type { Lang, Summary } from '../src/types'
import enTexts from '../locales/en-US.json'
import frTexts from '../locales/fr-FR.json'

const params = new URLSearchParams(location.search)
const lang: Lang = params.get('lang') === 'fr' ? 'fr' : 'en'
const dark = params.get('theme') === 'dark'
const t = COPY[lang]
const noop = () => {}

const SAMPLE = {
  en: {
    opening: "Let's go through your pull request. There are no wrong answers, and only you will see this.",
    q1: 'Your description says shipping is retried five times with backoff. What does the webhook answer the payment provider while those retries run?',
    reaction: 'Got it.',
    q2: 'Two deliveries of the same event arrive a few milliseconds apart. Walk me through what happens.',
    draft: 'So the webhook waits for the retries to finish, and then it answers two hundred once shipping',
    overall: 'You know the retry path well. Re-read how the webhook answers while it retries, and how two close deliveries are handled.',
  },
  fr: {
    opening: 'On parcourt ta pull request ensemble. Il n’y a pas de mauvaise réponse, et personne d’autre que toi ne verra cet échange.',
    q1: 'Ta description dit que l’expédition est relancée cinq fois avec un délai croissant. Que répond le webhook au prestataire de paiement pendant ces relances ?',
    reaction: 'D’accord.',
    q2: 'Deux livraisons du même événement arrivent à quelques millisecondes d’écart. Raconte-moi ce qui se passe.',
    draft: 'Alors le webhook attend que les relances soient terminées, puis il répond deux cents une fois que l’expédition',
    overall: 'Tu maîtrises bien le chemin des relances. Revois ce que répond le webhook pendant les relances, et le cas de deux livraisons rapprochées.',
  },
}[lang]

const summary: Summary = {
  overall: SAMPLE.overall,
  items: [
    {
      questionId: 'q3',
      topic: lang === 'fr' ? 'Remboursements partiels' : 'Partial refunds',
      file: 'src/payments/webhook.ts',
      line: 41,
      status: 'not_discussed',
      note: lang === 'fr' ? 'On n’a pas eu le temps d’en parler. Relis comment le montant est mis à jour.' : 'You didn’t get to this one. Re-read how the amount is updated.',
      quote: '',
    },
    {
      questionId: 'q1',
      topic: lang === 'fr' ? 'Réponse pendant les relances' : 'Answer while retrying',
      file: 'src/payments/webhook.ts',
      line: 20,
      status: 'recheck',
      note:
        lang === 'fr'
          ? 'Le webhook attend la fin des relances avant de répondre, ce qui peut dépasser les 5 secondes de CONTRIBUTING.md.'
          : 'The webhook waits for every retry before it answers, which can take longer than the 5 seconds CONTRIBUTING.md allows.',
      quote: SAMPLE.draft,
    },
    {
      questionId: 'q2',
      topic: lang === 'fr' ? 'Événements en double' : 'Duplicate events',
      file: 'src/payments/webhook.ts',
      line: 9,
      status: 'clear',
      note: lang === 'fr' ? 'Tu as expliqué comment l’identifiant d’événement évite le double traitement.' : 'You explained how the event id stops a second run.',
      quote: lang === 'fr' ? 'on garde les identifiants déjà vus' : 'we keep the ids we have already seen',
    },
  ],
}

const pageStyles = xcss({ backgroundColor: 'elevation.surface', padding: 'space.400', minHeight: '100vh' })
const sectionStyles = xcss({ width: '745px', paddingInlineStart: 'space.300', position: 'relative' })
const frameStyles = xcss({ width: '721px', marginBlockStart: 'space.100', outline: '1px dashed', outlineColor: 'color.border', outlineOffset: '0' })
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
  progress: t.progress(1, 4),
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

// The panel header comes from the manifest's translation files, so the
// gallery always shows the title Bitbucket will show.
const PANEL_TITLE: Record<Lang, string> = { en: enTexts.panel.title, fr: frTexts.panel.title }

const states: [string, ReactNode][] = [
  ['Intro', <Intro t={t} lang={lang} canListen preparing={false} onLang={noop} onStart={noop} />],
  ['Intro, reading the pull request', <Intro t={t} lang={lang} canListen preparing onLang={noop} onStart={noop} />],
  ['Speaking the first question', <Conversation {...conversation} voice="speaking" help={t.help.speaking} />],
  [
    'Listening, live transcript',
    <Conversation {...conversation} lead={SAMPLE.reaction} question={SAMPLE.q2} progress={t.progress(2, 4)} voice="listening" draft={SAMPLE.draft} help={t.help.listening} />,
  ],
  [
    'Thinking',
    <Conversation {...conversation} lead={SAMPLE.reaction} question={SAMPLE.q2} progress={t.progress(2, 4)} voice="paused" thinking draft={SAMPLE.draft} help={t.help.thinking} />,
  ],
  [
    'Paused, microphone blocked',
    <Conversation
      {...conversation}
      voice="paused"
      help={t.help.paused}
      notice={<Notice appearance="warning" message={micProblemOf('not-allowed', t.mic)} />}
    />,
  ],
  ['Silence, start over asked', <Conversation {...conversation} voice="listening" help={t.help.silent} confirming />],
  ['Typing in a browser without voice', <Conversation {...conversation} canListen={false} voice="idle" draft="It answers 200 right away" help={t.help.noVoice('Ctrl+Enter')} />],
  ['Writing the summary', <Writing t={t} />],
  ['Summary', <SummaryView t={t} summary={summary} prUrl="https://bitbucket.org/ws/repo/pull-requests/1" confirming={false} onOpen={noop} onStartOver={noop} onConfirm={noop} onCancel={noop} />],
  [
    'Error',
    <>
      <Intro t={t} lang={lang} canListen preparing={false} onLang={noop} onStart={noop} />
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
            <Section key={index} title={PANEL_TITLE[lang]} caption={`${index}. ${caption}`}>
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
