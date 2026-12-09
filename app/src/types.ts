// The shapes shared by the server and the panel.

export type Lang = 'en' | 'fr'

/** A changed file of the pull request and the new-file lines it adds. */
export type ChangedFile = { file: string; lines: number[] }

/** Everything the interviewer reads about one pull request. */
export type PrContext = {
  title: string
  description: string
  headCommit: string | null
  commits: string[]
  diff: string
  docs: { path: string; text: string }[]
}

/** One planned question, tied to a place in the diff. */
export type PlanQuestion = {
  id: string
  topic: string
  file: string
  /** a changed line of the file, or null when the model pointed elsewhere */
  line: number | null
  question: string
}

export type Turn = {
  role: 'ai' | 'dev'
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
  lang: Lang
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
  createdAt: number
  updatedAt: number
}

/** What the panel receives about a session. */
export type SessionView = {
  id: string
  status: Session['status']
  lang: Lang
  turns: { role: Turn['role']; text: string }[]
  asked: number
  total: number
  summary: Summary | null
  vocabulary: string[]
}

/** What every resolver answers the panel. */
export type Reply = { session?: SessionView | null; error?: string; wait?: true; ready?: true; stale?: true }

/** Where a request comes from, read from the trusted resolver context. */
export type Where = { accountId: string; workspaceId: string; repoUuid: string; prId: number }
