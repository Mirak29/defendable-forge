// The shapes shared by the server and the panel.

/** A changed file of the pull request and the new-file lines it adds. */
export type ChangedFile = { file: string; lines: number[] }

/** Everything the interviewer reads about one pull request. */
export type PrContext = {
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
  | { decision: 'next'; reaction: string }

export type Status = 'clear' | 'recheck' | 'not_discussed'

export type SummaryItem = {
  questionId: string
  topic: string
  file: string
  line: number | null
  status: Status
  note: string
  quote: string
}

export type Summary = { overall: string; items: SummaryItem[] }

export type Session = {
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
  /**
   * A move prepared at a pause, applied by commit if nothing was said since.
   * `answer` is the transcript the panel sent; `heard` the corrected answer kept.
   */
  pending?: { turns: number; answer: string; heard: string; move: Move }
  /** the author chose to show reviewers the badge of the merge check (see badge.ts) */
  shared?: boolean
  createdAt: number
  updatedAt: number
}

/** What the panel receives about a session. */
export type SessionView = {
  id: string
  status: Session['status']
  turns: Pick<Turn, 'role' | 'lead' | 'text'>[]
  asked: number
  total: number
  summary: Summary | null
  vocabulary: string[]
  prUrl: string | null
  /** reviewers see the author's badge in the merge check */
  shared: boolean
  /** what reviewers see, or would see once shared; null until there is a summary */
  badge: BadgePreview | null
}

/** What reviewers see in the pull request: the merge check's name and its message. */
export type BadgePreview = { name: string; message: string }

/**
 * Why a request failed, as the panel explains it.
 * "unexpected" covers everything the person cannot act on.
 */
export type ProblemCode = 'no_changes' | 'not_in_pr' | 'session_lost' | 'unexpected'

/** A failure the person can understand and act on. */
export class Problem extends Error {
  constructor(readonly code: ProblemCode) {
    super(code)
  }
}

/** What every resolver answers the panel. */
export type Reply = { session?: SessionView | null; problem?: ProblemCode; wait?: true; ready?: true; stale?: true }

/** Where a request comes from, read from the trusted resolver context. */
export type Where = { accountId: string; workspaceId: string; repoUuid: string; prId: number }
