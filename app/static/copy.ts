// Every word the panel shows, in the language of the conversation.
// Atlassian content rules: sentence case, short imperative buttons, no "please",
// no exclamation marks; French puts a non-breaking space before ? : ! ;
import type { Lang, ProblemCode, Status } from '../src/types'

export type Message = { title: string; body: string }

type Copy = {
  loading: string
  intro: string
  privacy: string
  voiceNote: string
  noVoice: string
  language: string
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
  quote: (words: string) => string
  statuses: Record<Status, string>
  problems: Record<ProblemCode, Message>
  mic: { blocked: Message; missing: Message; network: Message; language: Message; other: Message }
}

export const LANG_NAMES: Record<Lang, string> = { en: 'English', fr: 'Français' }

export const COPY: Record<Lang, Copy> = {
  en: {
    loading: 'Loading',
    intro: 'Answer some questions about your changes, out loud, in a few minutes. Then get a private summary of what to re-check.',
    privacy: 'Only you can see your answers and the summary.',
    voiceNote: 'Your browser’s speech service transcribes your voice.',
    noVoice: 'Voice answers need Chrome or Edge. In this browser, you type your answers.',
    language: 'Language',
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
  },
  fr: {
    loading: 'Chargement',
    intro:
      'Réponds à voix haute à des questions sur tes changements, en quelques minutes. Puis reçois un résumé privé de ce qu’il faut revoir.',
    privacy: 'Personne d’autre que toi ne voit tes réponses ni le résumé.',
    voiceNote: 'Ta voix est transcrite par le service vocal de ton navigateur.',
    noVoice: 'Les réponses vocales nécessitent Chrome ou Edge. Dans ce navigateur, tu tapes tes réponses.',
    language: 'Langue',
    start: 'Expliquer mes changements',
    preparing: 'Lecture de ta pull request…',
    waitHint: 'Cela peut prendre jusqu’à 30 secondes.',
    progress: (asked, total) => `Question ${asked} sur ${total}`,
    status: { speaking: 'Lecture', listening: 'À l’écoute', paused: 'En pause', thinking: 'Réflexion…' },
    answer: 'Ta réponse',
    placeholder: { voice: 'Parle ou tape ta réponse', typing: 'Tape ta réponse' },
    help: {
      speaking: 'Écoute la question. Defendable t’écoute dès qu’elle se termine.',
      listening: 'Réponds à voix haute. Defendable continue quand tu as fini de parler.',
      silent: 'Prends ton temps. Si tu ne sais pas, dis-le et Defendable passe à la suite.',
      paused: 'Tape ta réponse, ou sélectionne Reprendre pour parler.',
      thinking: 'Defendable lit ta réponse.',
      typed: (key) => `Sélectionne Envoyer ou appuie sur ${key} quand tu as fini.`,
      noVoice: (key) => `Tape ta réponse, puis sélectionne Envoyer ou appuie sur ${key}.`,
    },
    actions: 'Actions de réponse',
    send: 'Envoyer',
    pause: 'Pause',
    resume: 'Reprendre',
    repeat: 'Répéter',
    startOver: 'Recommencer',
    cancel: 'Annuler',
    tryAgain: 'Réessayer',
    confirmConversation: 'Recommencer ? Tes réponses seront supprimées.',
    confirmSummary: 'Recommencer ? Ce résumé sera supprimé.',
    writing: 'Rédaction de ton résumé…',
    summaryTitle: 'Ton résumé',
    summaryNote: 'Personne d’autre que toi ne le voit. Une IA l’a rédigé à partir de tes réponses, vérifie-le.',
    points: 'Points de ton résumé',
    quote: (words) => `« ${words} »`,
    statuses: { recheck: 'À revoir', not_discussed: 'Non abordé', clear: 'Clair' },
    problems: {
      unexpected: { title: 'Defendable n’a pas pu répondre', body: 'Un problème est survenu de notre côté. Réessaie dans un instant.' },
      no_changes: {
        title: 'Rien à expliquer pour l’instant',
        body: 'Cette pull request ne contient aucun changement. Pousse un commit, puis réessaie.',
      },
      not_in_pr: { title: 'Pull request introuvable', body: 'Ouvre Defendable depuis une pull request, avec ton compte Bitbucket.' },
      session_lost: { title: 'Conversation expirée', body: 'Recommence pour expliquer à nouveau cette pull request.' },
    },
    mic: {
      blocked: {
        title: 'Micro bloqué',
        body: 'Autorise le micro pour cette page dans les paramètres du site de ton navigateur, puis sélectionne Reprendre. Tu peux aussi taper ta réponse.',
      },
      missing: { title: 'Aucun micro détecté', body: 'Branche un micro, puis sélectionne Reprendre. Tu peux aussi taper ta réponse.' },
      network: {
        title: 'Reconnaissance vocale indisponible',
        body: 'Ton navigateur n’a pas pu joindre son service vocal. Sélectionne Reprendre pour réessayer, ou tape ta réponse.',
      },
      language: { title: 'Langue non prise en charge', body: 'Ton navigateur ne reconnaît pas la voix dans cette langue. Tape plutôt ta réponse.' },
      other: { title: 'Saisie vocale interrompue', body: 'Sélectionne Reprendre pour réessayer, ou tape ta réponse.' },
    },
  },
}

/** The panel's language from Bitbucket's locale ("fr-FR"), English otherwise. */
export const langOfLocale = (locale?: string | null): Lang => (locale?.toLowerCase().startsWith('fr') ? 'fr' : 'en')

/** "fr", "fr-FR", "fr_CA" → fr; "en-US" → en; any other language → null. */
const spoken = (tag: string): Lang | null => (/^fr(?:$|[-_])/i.test(tag) ? 'fr' : /^en(?:$|[-_])/i.test(tag) ? 'en' : null)

/**
 * The language the panel opens in: the language Bitbucket is shown in. On
 * bitbucket.org that follows the browser (Forge may still pass en-US), so the
 * browser's first French or English language wins, then the account locale.
 */
export function langOf(browser: readonly string[], locale?: string | null): Lang {
  return browser.map(spoken).find((lang) => lang !== null) ?? langOfLocale(locale)
}

/** What to tell the person when speech recognition fails with this error code. */
/** The speech error codes of a microphone the person or the browser refused. */
export const isRefused = (code: string) => code === 'not-allowed' || code === 'service-not-allowed'

export function micProblemOf(code: string, mic: Copy['mic']): Message {
  if (isRefused(code)) return mic.blocked
  if (code === 'audio-capture') return mic.missing
  if (code === 'network') return mic.network
  if (code === 'language-not-supported') return mic.language
  return mic.other
}

/** The keyboard shortcut that sends a typed answer, as this platform writes it. */
export const shortcutKey = (platform: string) => (/mac/i.test(platform) ? '⌘+Enter' : 'Ctrl+Enter')
