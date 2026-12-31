/**
 * API Data Transfer Objects (DTOs)
 *
 * These are the shapes of data that cross the API/frontend boundary over HTTP.
 * They are NOT domain aggregates — domain logic lives in apps/api/src/domain/.
 *
 * Rules:
 * - Types here must match what the API serializes to JSON
 * - No methods, no invariants, no business logic
 * - All dates are ISO strings (not Date objects — JSON doesn't have Date)
 * - All IDs are plain strings (not branded types — branding is a compile-time API concern)
 *
 * Naming convention: suffix DTOs with nothing (keep it clean for consumer use),
 * but if a type conflicts with a domain type of the same name, suffix it with `DTO`.
 */

export type Difficulty = 'easy' | 'medium' | 'hard'
export type KataType = 'code' | 'chat' | 'whiteboard' | 'review'
export type KataStatus = 'draft' | 'published' | 'archived'
export type SessionStatus = 'preparing' | 'active' | 'completed' | 'failed'
export type Verdict = 'passed' | 'passed_with_notes' | 'needs_work'
export type UserLevel = 'junior' | 'mid' | 'senior'
export type RubricSeverity = 'high' | 'medium' | 'low'

// Code-review kata rubric (PRD 027). Each `expectedIssues` entry is what the
// sensei evaluates the learner's review against; `contextNotes` is extra
// background the learner never sees but the sensei should consider.
export interface RubricIssue {
  title: string
  severity: RubricSeverity
  why: string
}

// The line the bug is on, 1-based in the kata's starter code. Its presence
// makes the kata a point kata (D52): tap a line, then explain why. `also`
// lists other lines that are equally right, such as a plan node's filter line.
export interface PointAnswerKey {
  shape: 'point'
  line: number
  also?: number[]
}

// What the fixed starter code prints. Checked against a real run in Piston;
// compared after normalizing line endings and trailing whitespace.
export interface PredictAnswerKey {
  shape: 'predict'
  output: string
}

// Every order of the starter code's lines that is correct, 1-based. The
// author writes the lines shuffled; a line in no accepted order is a distractor.
export interface OrderAnswerKey {
  shape: 'order'
  accepted: number[][]
}

export type AnswerKey = PointAnswerKey | PredictAnswerKey | OrderAnswerKey

export interface Rubric {
  expectedIssues: RubricIssue[]
  contextNotes?: string
  answer?: AnswerKey
  // One strong answer, in prose. Code, chat and whiteboard kata use it with
  // expectedIssues as the points that answer must cover.
  reference?: string
}

export type AnswerShape = AnswerKey['shape']

export type ClaritySignal = 'clear' | 'somewhat_unclear' | 'confusing'
export type TimingSignal = 'too_short' | 'about_right' | 'too_long'
export type EvaluationSignal = 'fair_and_relevant' | 'too_generic' | 'missed_the_point'

export interface UserDTO {
  id: string
  username: string
  avatarUrl: string
  createdAt: string // ISO string
  isCreator?: boolean
  timeZone?: string | null // IANA name; null until the browser reports one
}

export interface KataDTO {
  id: string
  title: string
  description: string
  duration: number
  difficulty: Difficulty
  type: KataType
  language: string[]
  tags: string[]
  starterCode?: string | null
  answerShape?: AnswerShape | null
  hasTests?: boolean // the learner can run the kata's tests before submitting
  testsGate?: boolean // a bug-fix kata: a fix that fails the tests is needs_work
}

export interface VariationDTO {
  id: string
  kataId: string
  ownerRole: string
  ownerContext: string
}

export interface SessionDTO {
  id: string
  kataId: string
  variationId: string
  body: string
  status: SessionStatus
  startedAt: string // ISO string
  completedAt: string | null
}

export interface AttemptDTO {
  id: string
  sessionId: string
  userResponse: string
  verdict: Verdict | null
  analysis: string | null
  topicsToReview: string[]
  isFinalEvaluation: boolean
  submittedAt: string // ISO string
}

export interface FeedbackDTO {
  clarity: ClaritySignal | null
  timing: TimingSignal | null
  evaluation: EvaluationSignal | null
  note: string | null
}

// ── Recognition (Belts + Milestones) ────────────────────────────────

export type BeltRank = 'white' | 'yellow' | 'green' | 'brown' | 'black'

export interface BeltFactors {
  completed: number
  distinctClusters: number
  activeDays30: number
  daysAtRank: number
}

export interface BeltDTO {
  rank: BeltRank
  factors: BeltFactors
}

export interface BeltPromotionDTO {
  rank: BeltRank
  reachedAt: string  // ISO
}

export interface NextBeltDTO {
  rank: BeltRank
  criteria: BeltFactors
}

export interface MilestoneDTO {
  id: string         // FIRST_KATA, POLYGLOT, CONSISTENT, 5_STREAK, SCROLL_* (preserved)
  earnedAt: string   // ISO
  contextRef: string | null  // session id or scroll slug
}

// ── Activity heatmap ─────────────────────────────────────────────────

/** One day in the activity heatmap. Date is YYYY-MM-DD (ISO date only). */
export interface HeatmapDayDTO {
  date: string
  count: number
}

// ── Session row projections shared across surfaces ───────────────────

/** Compact session row used by /dashboard (last 5) and /history (paged). */
export interface SessionSummaryDTO {
  id: string
  kataTitle: string
  kataType: string
  difficulty: string
  verdict: string | null
  startedAt: string
}

/** Public-profile session row. The id is there only when the owner shared the result. */
export interface PublicSessionDTO extends Omit<SessionSummaryDTO, 'id'> {
  id: string | null
  status: string
  completedAt: string | null
}

/** GET /dashboard */
export interface DashboardDTO {
  streak: number
  totalCompleted: number
  todayComplete: boolean
  todaySession: { id: string; kataTitle: string; verdict: string | null } | null
  activeSessionId: string | null
  dailyKataMinutes: number | null
  heatmapData: HeatmapDayDTO[]
  recentSessions: SessionSummaryDTO[]
  weakAreas: Array<{ topic: string; frequency: number }>
  practicePatterns: {
    avgTimeMinutes: number
    mostAvoidedType: string | null
    sessionsTimedOut: number
  }
  weeklyGoal: { target: number | null; completed: number }
  belt: BeltDTO
}

// ── Evaluation WebSocket ────────────────────────────────────────────────────

export interface EvaluationResultDTO {
  verdict: Verdict
  analysis: string
  topicsToReview: string[]
  followUpQuestion: string | null
  isFinalEvaluation: boolean
}

export interface ExecutionResultDTO {
  stdout: string
  stderr: string
  exitCode: number
  timedOut: boolean
  outputExceeded: boolean
  runTimeoutMs: number
  executionTimeMs: number
  failure?: 'compile' | 'unavailable'
}

export type EvaluationErrorCode =
  | 'ATTEMPT_NOT_FOUND'
  | 'SESSION_NOT_FOUND'
  | 'ATTEMPT_LIMIT_REACHED'
  | 'LLM_STREAM_ERROR'
  | 'INVALID_MESSAGE'
  | 'INTERNAL_ERROR'

export type EvaluationClientMessage =
  | { type: 'submit'; attemptId: string }
  | { type: 'reconnect'; attemptId: string }

export type EvaluationServerMessage =
  | { type: 'ready' }
  | { type: 'executing' }
  | { type: 'execution_result'; result: ExecutionResultDTO }
  | { type: 'token'; content: string }
  | { type: 'evaluation'; result: EvaluationResultDTO }
  | { type: 'complete'; isFinal: boolean }
  | { type: 'error'; code: EvaluationErrorCode }

// ── Kata history ─────────────────────────────────────────────────────

export type HistoryOutcome = 'passed' | 'passed_with_notes' | 'needs_work' | 'expired' | 'no_evaluation'
export type HistoryOutcomeFilter = 'all' | HistoryOutcome

export interface HistorySessionDTO extends SessionSummaryDTO {
  status: string
  completedAt: string | null
  outcome: HistoryOutcome
}

/** GET /history. `total` counts the filtered sessions, `recordTotal` all of them. */
export interface HistoryPageDTO {
  sessions: HistorySessionDTO[]
  total: number
  recordTotal: number
  page: number
  totalPages: number
}
