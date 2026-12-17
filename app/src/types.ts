// The shapes shared by the server and the panel.

export const MAX_ANSWER_CHARS = 4000

/** A changed file of the pull request and the new-file lines it adds. */
export type ChangedFile = { file: string; lines: number[] }

/** Everything the interviewer reads about one pull request. */
export type PrContext = {
  partial?: boolean
  title: string
  description: string
  headCommit: string | null
  /** the pull request's page in Bitbucket */
  url: string | null
  commits: string[]
  diff: string
  docs: { path: string; text: string }[]
  /** existing code linked to the change (see related-code.ts); absent from contexts saved before it existed */
  related?: { path: string; why: string; text: string }[]
}

/**
 * What a question is about (see docs/QUESTIONS.md): the opener on what the
 * change is for, the code around it, a choice to defend, what happens when.
 */
export type QuestionKind = 'opener' | 'around' | 'choice' | 'what_if'

/** One planned question, tied to a place in the diff. */
export type PlanQuestion = {
  concept?: import('./learning/taxonomy').Concept
  assisted?: boolean
  hinted?: boolean
  /** answered past the AI allowance: the answer stays private and never counts for the team */
  unassessed?: boolean
  hint?: string
  id: string
  /** absent from plans made before kinds existed */
  kind?: QuestionKind
  topic: string
  file: string
  /** a changed line of the file, or null when the model pointed elsewhere */
  line: number | null
  question: string
}

export type Turn = {
  role: 'ai' | 'dev'
  /** what the interviewer says before the question: a welcome or a short reaction */
  lead?: string
  text: string
  questionId: string | null
  at: number
}

/** What the interviewer does after an answer. */
export type Move =
  | { decision: 'wait' }
  | { decision: 'follow_up'; text: string }
  | { decision: 'next'; reaction: string; assisted?: boolean }

export type Status = 'clear' | 'recheck' | 'not_discussed'

export type Feedback = { useful: boolean } | { questionId: string; disputed: boolean }

export type SummaryItem = {
  reference?: string
  disputed?: boolean
  reading?: { path: string; excerpt: string }
  questionId: string
  topic: string
  file: string
  line: number | null
  status: Status
  note: string
  quote: string
}

/** unassessed: written without AI after the model failed; private only, never shared or counted for the team */
export type Summary = { useful?: boolean; unassessed?: true; overall: string; items: SummaryItem[] }

export type Session = {
  conditions?: import('./learning/taxonomy').Conditions
  contribution?: import('./learning/taxonomy').Receipt & { key: string }
  badgeVersion?: 2
  partial?: boolean
  revision?: string
  expiresAt?: number
  typed?: boolean
  id: string
  accountId: string
  repoUuid: string
  prId: number
  headCommit: string | null
  /** the pull request's page, to link the summary to the diff */
  prUrl?: string | null
  plan: PlanQuestion[]
  /** spoken words of the code: they bias the speech recognition and help correct it */
  vocabulary: string[]
  status: 'asking' | 'summarizing' | 'done'
  /** index of the question being asked; plan.length once all are asked */
  current: number
  followUps: number
  turns: Turn[]
  summary: Summary | null
  /** paid model calls made so far for this reflection, counted before each call */
  calls?: number
  /** model calls allowed while answering, set at the start from the plan length */
  budget?: number
  /** summary attempts made, counted apart from the answering allowance */
  summaryAttempts?: number
  /** a summary is being written until then; a second tab waits instead of paying again */
  workingUntil?: number
  /**
   * A move prepared at a pause, applied by commit if nothing was said since.
   * Preserve the exact submitted answer.
   */
  pending?: { final?: boolean; turns: number; answer: string; move: Move; unassessed?: true }
  /** the author chose to show reviewers their badge in the panel */
  shared?: boolean
  createdAt: number
  updatedAt: number
}

/** What the panel receives about a session. */
export type SessionView = {
  summaryRevision?: string
  retentionDays?: number
  contribution?: import('./learning/taxonomy').Receipt
  signals?: import('./learning/taxonomy').Signal[]
  hint?: string
  location?: Pick<PlanQuestion, 'file' | 'line'>
  followUp?: boolean
  outdated?: boolean
  partial?: boolean
  typed?: boolean
  id: string
  status: Session['status']
  turns: Pick<Turn, 'role' | 'lead' | 'text'>[]
  asked: number
  total: number
  summary: Summary | null
  vocabulary: string[]
  prUrl: string | null
  /** reviewers see the author's badge in the panel */
  shared: boolean
  /** what reviewers see, or would see once shared; null until there is a summary */
  badge: BadgePreview | null
}

/** What reviewers see in the pull request: the badge's name and its message. */
export type BadgePreview = { name: string; message: string }

/**
 * Why a request failed, as the panel explains it.
 * "unexpected" covers everything the person cannot act on.
 */
export type ProblemCode = 'access' | 'limit' | 'rate_limit' | 'unavailable' | 'unsupported' | 'too_long' | 'conflict' | 'outdated' | 'no_changes' | 'not_in_pr' | 'session_lost' | 'unexpected'

/** A failure the person can understand and act on. */
export class Problem extends Error {
  constructor(readonly code: ProblemCode) {
    super(code)
  }
}

/** What every resolver answers the panel. */
export type Reply = {
  sampleNote?: string
  pullRequests?: string
  retentionDays?: number
  group?: boolean
  names?: string[]
  resources?: import('./learning/actions').Resources
  progress?: import('./learning/progress').Progress
  insights?: import('./learning/aggregate').Insight[]
  review?: { badge: BadgePreview | null }
  head?: string | null
  session?: SessionView | null
  problem?: ProblemCode
  wait?: true
  ready?: true
  /** another tab is doing this paid work: read the result again shortly */
  working?: true
  /** no AI may judge this answer: only the developer's Continue ends it */
  manual?: true
  stale?: true
}

/** Where a request comes from, read from the trusted resolver context. */
export type Where = { accountId: string; workspaceId: string; repoUuid: string; prId: number }
