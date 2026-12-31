import { createHash } from 'node:crypto'
import { and, count, desc, eq, gte, lt, sql } from 'drizzle-orm'
import { Hono, type Context } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { getCookie } from 'hono/cookie'
import { streamSSE } from 'hono/streaming'
import { z } from 'zod'
import { kataTypeSchema, type Rubric } from '@dojo/shared'
import { config } from '../../../config'
import { composePointAnswer, isLineInCode } from '../../../domain/practice/point-answer'
import { composePredictAnswer, isValidPrediction } from '../../../domain/practice/predict-answer'
import { composeOrderAnswer, isValidOrder } from '../../../domain/practice/order-answer'
import { revealedAnswer } from '../../../domain/practice/revealed-answer'
import { isBugFixKata, testsPassed } from '../../../domain/practice/bug-fix'
import { SessionExpiredError } from '../../../domain/shared/errors'
import { KataId, SessionId, UserId } from '../../../domain/shared/types'
import { executionQueue, useCases } from '../../container'
import { trackEvent } from '../../observability/metrics'
import { db } from '../../persistence/drizzle/client'
import { attempts, errors, playgroundRuns, sessions, userPreferences, users } from '../../persistence/drizzle/schema'
import { DEFAULT_TIME_ZONE, isWeekend } from '../../../domain/practice/practice-day'
import { requireAuth } from '../middleware/auth'
import { kataRunLimiter } from '../middleware/scroll-execution-limiter'
import { uuidParam } from '../middleware/uuidParam'
import type { AppEnv } from '../app-env'
import { SUMI } from '../sumi'
import { pendingAttempts } from './pending-attempts'
import { issueWsTicket } from './ws-tickets'
import { log } from '../../observability/logger'

export const practiceRoutes = new Hono<AppEnv>()

// ---------------------------------------------------------------------------
// GET /auth/me
// ---------------------------------------------------------------------------

practiceRoutes.get('/auth/me', requireAuth, (c) => {
  const user = c.get('user')
  return c.json({
    id: user.id,
    username: user.username,
    avatarUrl: user.avatarUrl,
    createdAt: user.createdAt.toISOString(),
    timeZone: user.timeZone,
    isCreator: !!config.CREATOR_GITHUB_ID && user.githubId === config.CREATOR_GITHUB_ID,
  })
})

// ---------------------------------------------------------------------------
// POST /access-requests (public — no auth required)
// ---------------------------------------------------------------------------

const accessRequestSchema = z.object({
  githubHandle: z
    .string()
    .min(1)
    .max(39)
    .regex(/^@?[a-zA-Z0-9](?:[a-zA-Z0-9-]){0,38}$/, 'Invalid GitHub handle'),
  reason: z.string().max(1000).optional(),
})

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c])
}

practiceRoutes.post('/access-requests', async (c) => {
  const body = await c.req.json()
  const parsed = accessRequestSchema.safeParse(body)
  if (!parsed.success) return c.json({ error: 'Invalid request' }, 400)

  const { githubHandle, reason } = parsed.data

  if (!config.RESEND_API_KEY || !config.RESEND_FROM_EMAIL) {
    log.warn('access_request.dropped', { reason: 'mail_not_configured' })
    return c.json({ error: 'Access request channel not available' }, 503)
  }

  const safeHandle = escapeHtml(githubHandle)
  const safeReason = escapeHtml(reason || '(not provided)')
  const handlePath = githubHandle.replace(/^@/, '')

  try {
    const { Resend } = await import('resend')
    const resend = new Resend(config.RESEND_API_KEY)
    await resend.emails.send({
      from: config.RESEND_FROM_EMAIL,
      to: config.RESEND_FROM_EMAIL.replace(/.*<(.+)>/, '$1'),
      subject: `dojo_ access request: ${githubHandle}`,
      html: `
        <div style="font-family: monospace; padding: 20px;">
          <p><strong>GitHub:</strong> ${safeHandle}</p>
          <p><strong>Why:</strong> ${safeReason}</p>
          <p><strong>Profile:</strong> <a href="https://github.com/${handlePath}">github.com/${handlePath}</a></p>
        </div>
      `,
    })
  } catch (err) {
    log.error('access_request.delivery_failed', { err })
    return c.json({ error: 'Email delivery failed' }, 502)
  }

  return c.json({ ok: true })
})

// ---------------------------------------------------------------------------
// GET /katas
// ---------------------------------------------------------------------------

const kataFiltersSchema = z.object({
  mood: z.enum(['focused', 'regular', 'low_energy']).optional(),
  maxDuration: z.coerce.number().int().positive().optional(),
  type: kataTypeSchema.optional(),
  language: z.string().regex(/^[a-z]{1,20}$/).optional(),
})

practiceRoutes.get('/katas', requireAuth, async (c) => {
  const user = c.get('user')
  const query = c.req.query()
  const parsed = kataFiltersSchema.safeParse({
    mood: query['mood'],
    maxDuration: query['maxDuration'],
    type: query['type'],
    language: query['language'],
  })
  if (!parsed.success) return c.json({ error: 'Invalid filters' }, 400)

  const exerciseList = await useCases.getKataOptions.execute({
    userId: UserId(user.id),
    filters: parsed.data,
    timeZone: user.timeZone ?? DEFAULT_TIME_ZONE,
  })

  return c.json(
    exerciseList.map((ex) => ({
      id: ex.id,
      title: ex.title,
      description: ex.description,
      duration: ex.durationMinutes,
      difficulty: ex.difficulty,
      type: ex.type,
      language: ex.languages,
      tags: ex.tags,
    })),
  )
})

// ---------------------------------------------------------------------------
// POST /sessions
// ---------------------------------------------------------------------------

const startSessionSchema = z.object({
  kataId: z.uuid(),
})

practiceRoutes.post('/sessions', requireAuth, async (c) => {
  const user = c.get('user') as { id: string }
  const body = await c.req.json()
  const parsed = startSessionSchema.safeParse(body)
  if (!parsed.success) return c.json({ error: 'Invalid request body' }, 400)

  return startKataSession(c, user.id, KataId(parsed.data.kataId))
})

// Today's surprise micro kata, or one more once a micro kata is done today (D53, D54).
practiceRoutes.post('/sessions/daily', requireAuth, async (c) => {
  const user = c.get('user')
  const pick = await useCases.pickDailyKata.execute(UserId(user.id), user.timeZone ?? DEFAULT_TIME_ZONE)
  if (!pick) return c.json({ error: 'No daily kata available' }, 404)
  return startKataSession(c, user.id, pick.kataId, true)
})

async function startKataSession(c: Context<AppEnv>, userId: string, kataId: KataId, daily = false) {
  // Fetch kata to pick a random variation
  const kata = await useCases.getKataById.execute(kataId)
  if (!kata) return c.json({ error: 'Kata not found' }, 404)
  if (kata.variations.length === 0) return c.json({ error: 'Kata has no variations' }, 422)

  const variation = kata.variations[Math.floor(Math.random() * kata.variations.length)]

  const session = await useCases.startSession.execute({
    userId: UserId(userId),
    kataId,
    variationId: variation.id,
    daily,
  })

  // Generate kata body in background — don't block the response. Errors
  // are reported and the session is marked failed inside the use case;
  // the catch here is a last-resort no-op so the orphan promise never
  // trips an unhandled-rejection.
  //
  // When FF_LLM_PREP_STREAMING_ENABLED is on the SSE endpoint
  // (GET /sessions/:id/body-stream) owns the LLM call and we skip the
  // background kick-off so we don't double-call the model.
  if (!config.FF_LLM_PREP_STREAMING_ENABLED) {
    void useCases.generateSessionBody
      .execute({ sessionId: session.id, kataId: session.kataId, variationId: session.variationId, level: session.level })
      .catch(() => {})
  }

  // Funnel signal — playground → kata conversion. Fire-and-forget: a
  // failed lookup must never block a real session creation. See spec
  // 027 §4.8.
  void trackPlaygroundConversion(c, session.id, userId).catch(() => {})

  return c.json({ sessionId: session.id }, 201)
}

// Spec 027 §4.8: playground_signup_conversion fires when a session is
// created and the same browser previously ran code in the playground
// (matching `dojo_playground_session` cookie → `session_hash` within 24h).
// Intentionally simpler than "first-ever attempt submission" — this
// catches the funnel at kata start, which is the earliest point we can
// tie to a playground visit using the cookie already in play.
async function trackPlaygroundConversion(
  c: Parameters<typeof getCookie>[0],
  sessionId: string,
  userId: string,
): Promise<void> {
  const playgroundSessionId = getCookie(c, 'dojo_playground_session')
  if (!playgroundSessionId) return

  const sessionHash = createHash('sha256')
    .update(`${playgroundSessionId}:${config.SESSION_SECRET}`)
    .digest('hex')
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000)

  const [row] = await db
    .select({ count: count() })
    .from(playgroundRuns)
    .where(
      and(
        eq(playgroundRuns.sessionHash, sessionHash),
        gte(playgroundRuns.createdAt, since),
      ),
    )

  const playgroundRunCount = Number(row?.count ?? 0)
  if (playgroundRunCount === 0) return

  trackEvent('playground_signup_conversion', {
    sessionId,
    userId,
    playgroundRunCount,
    windowHours: 24,
  })
}

// ---------------------------------------------------------------------------
// GET /sessions/:id
// ---------------------------------------------------------------------------

practiceRoutes.post('/sessions/:id/ws-ticket', requireAuth, uuidParam('id', { error: 'Session not found' }), async (c) => {
  const user = c.get('user') as { id: string }
  const sessionId = c.req.param('id')!

  const session = await useCases.getSession.execute(SessionId(sessionId))
  if (!session) return c.json({ error: 'Session not found' }, 404)
  if (session.userId !== user.id) return c.json({ error: 'Forbidden' }, 403)

  return c.json({ ticket: issueWsTicket(user.id, sessionId) })
})

// The owner's Share: the public page of a result exists only after this.
practiceRoutes.post('/sessions/:id/share', requireAuth, uuidParam('id', { error: 'Session not found' }), async (c) => {
  const sessionId = c.req.param('id')!

  const session = await useCases.getSession.execute(SessionId(sessionId))
  if (!session) return c.json({ error: 'Session not found' }, 404)
  if (session.userId !== c.get('user').id) return c.json({ error: 'Forbidden' }, 403)
  if (session.status !== 'completed' && session.status !== 'failed') {
    return c.json({ error: 'Only a finished kata can be shared' }, 409)
  }

  await db.update(sessions).set({ sharedAt: new Date() }).where(eq(sessions.id, sessionId))
  return c.json({ ok: true })
})

practiceRoutes.delete('/sessions/:id/share', requireAuth, uuidParam('id', { error: 'Session not found' }), async (c) => {
  const sessionId = c.req.param('id')!

  const session = await useCases.getSession.execute(SessionId(sessionId))
  if (!session) return c.json({ error: 'Session not found' }, 404)
  if (session.userId !== c.get('user').id) return c.json({ error: 'Forbidden' }, 403)

  await db.update(sessions).set({ sharedAt: null }).where(eq(sessions.id, sessionId))
  return c.json({ ok: true })
})

practiceRoutes.get('/sessions/:id', requireAuth, uuidParam('id', { error: 'Session not found' }), async (c) => {
  const user = c.get('user') as { id: string }
  const sessionId = c.req.param('id')!

  const session = await useCases.getSession.execute(SessionId(sessionId))
  if (!session) return c.json({ error: 'Session not found' }, 404)
  if (session.userId !== user.id) return c.json({ error: 'Forbidden' }, 403)

  const kata = await useCases.getKataById.execute(session.kataId)
  if (!kata) return c.json({ error: 'Kata not found' }, 404)

  const variation = kata.variations.find((v) => v.id === session.variationId)

  // Fetch attempts for this session
  const sessionAttempts = await db
    .select()
    .from(attempts)
    .where(eq(attempts.sessionId, sessionId))
    .orderBy(desc(attempts.submittedAt))

  const finalAttempt = sessionAttempts.find((a) => a.isFinalEvaluation) ?? sessionAttempts[0] ?? null
  const earnedPieces = await useCases.piecesEarnedInSession(sessionId)
  const [sharing] = await db.select({ sharedAt: sessions.sharedAt }).from(sessions).where(eq(sessions.id, sessionId))

  return c.json({
    id: session.id,
    shared: !!sharing?.sharedAt,
    body: session.body,
    status: session.status,
    startedAt: session.startedAt.toISOString(),
    completedAt: session.completedAt?.toISOString() ?? null,
    variationId: session.variationId,
    ownerRole: variation?.ownerRole ?? '',
    kata: {
      id: kata.id,
      title: kata.title,
      description: kata.description,
      duration: kata.durationMinutes,
      difficulty: kata.difficulty,
      type: kata.type,
      language: kata.languages,
      tags: kata.tags,
      starterCode: kata.starterCode ?? null,
      answerShape: kata.rubric?.answer?.shape ?? null,
      hasTests: kata.type === 'code' && !!kata.testCode,
      testsGate: isBugFixKata(kata),
    },
    finalAttempt: finalAttempt
      ? {
          id: finalAttempt.id,
          userResponse: finalAttempt.userResponse,
          ...parseLlmResponse(finalAttempt.llmResponse),
          isFinalEvaluation: finalAttempt.isFinalEvaluation,
          submittedAt: finalAttempt.submittedAt.toISOString(),
        }
      : null,
    answer: finalAttempt?.isFinalEvaluation ? revealedAnswer(kata.rubric) : null,
    earnedPieces,
  })
})

// ---------------------------------------------------------------------------
// GET /sessions/:id/body-stream — S022 Part 6
// ---------------------------------------------------------------------------
//
// SSE endpoint that streams the kata body as the LLM produces it. Clients
// open this immediately after POST /sessions; the handler emits one
// `token` event per text delta and a final `done` event with the full
// body. On error a `error` event is emitted before the connection
// closes (the session itself is deleted by the use case).
//
// Idempotency: if `session.body` is already populated when the client
// connects (re-open after reload, or polling-fallback already won the
// race), the handler emits the full body in a single `token` + `done`
// pair and exits. The handler refuses to start a second LLM call for
// the same sessionId — concurrent connections during the same in-flight
// generation get a 409. The frontend retries with backoff in that case.

const inFlightStreams = new Set<string>()

practiceRoutes.get('/sessions/:id/body-stream', requireAuth, uuidParam('id', { error: 'Session not found' }), async (c) => {
  if (!config.FF_LLM_PREP_STREAMING_ENABLED) {
    return c.json({ error: 'Not found' }, 404)
  }

  const user = c.get('user') as { id: string }
  const sessionId = c.req.param('id')!

  const session = await useCases.getSession.execute(SessionId(sessionId))
  if (!session) return c.json({ error: 'Session not found' }, 404)
  if (session.userId !== user.id) return c.json({ error: 'Forbidden' }, 403)

  // Body already persisted — replay it as a single token event so the
  // client doesn't need a separate code path for the cached case.
  if (session.body) {
    return streamSSE(c, async (sse) => {
      await sse.writeSSE({ event: 'token', data: session.body })
      await sse.writeSSE({ event: 'done', data: '' })
    })
  }

  // Reject if a stream is already in flight for this session — a second
  // SSE connection would trigger a duplicate LLM call.
  if (inFlightStreams.has(sessionId)) {
    return c.json({ error: 'Stream already in progress' }, 409)
  }
  inFlightStreams.add(sessionId)

  return streamSSE(
    c,
    async (sse) => {
      try {
        for await (const chunk of useCases.generateSessionBody.executeStream({
          sessionId: SessionId(sessionId),
          kataId: session.kataId,
          variationId: session.variationId,
          level: session.level,
        })) {
          if (chunk) await sse.writeSSE({ event: 'token', data: chunk })
        }
        await sse.writeSSE({ event: 'done', data: '' })
      } catch (err) {
        await sse.writeSSE({
          event: 'error',
          data: err instanceof Error ? err.message : 'Unknown error',
        })
      } finally {
        inFlightStreams.delete(sessionId)
      }
    },
    async (_err, sse) => {
      // onError fires when the stream callback throws past our catch.
      // Defensive — clears the in-flight flag so a retry isn't blocked.
      inFlightStreams.delete(sessionId)
      await sse.writeSSE({ event: 'error', data: 'stream_failed' })
    },
  )
})

// ---------------------------------------------------------------------------
// POST /sessions/:id/attempts
// ---------------------------------------------------------------------------

// A first attempt is the code that /run executes, so both share one size cap.
const CODE_MAX = 64 * 1024
const answerBodyLimit = bodyLimit({ maxSize: 128 * 1024, onError: (c) => c.json({ error: 'payload_too_large' }, 413) })

const submitAttemptSchema = z.object({
  userResponse: z.string().min(1).max(CODE_MAX),
  pointedLine: z.number().int().positive().optional(),
  predictedOutput: z.string().optional(),
  order: z.array(z.number().int()).max(200).optional(),
})

type SubmitAttemptBody = z.infer<typeof submitAttemptSchema>

// The answer as stored for a point, predict or order kata; null when the body does not fit the kata's shape.
function shapedResponse(kata: { starterCode: string | null; rubric: Rubric | null }, body: SubmitAttemptBody): string | null {
  const { userResponse, pointedLine, predictedOutput, order } = body
  const given = [pointedLine, predictedOutput, order].filter((field) => field !== undefined).length
  const code = kata.starterCode
  switch (kata.rubric?.answer?.shape) {
    case 'point':
      if (!code || given !== 1 || pointedLine === undefined || !isLineInCode(code, pointedLine) || !userResponse.trim()) return null
      return composePointAnswer(code, pointedLine, userResponse)
    case 'predict':
      if (given !== 1 || predictedOutput === undefined || !isValidPrediction(predictedOutput) || !userResponse.trim()) return null
      return composePredictAnswer(predictedOutput, userResponse)
    case 'order':
      if (!code || given !== 1 || order === undefined || !isValidOrder(code, order) || !userResponse.trim()) return null
      return composeOrderAnswer(order, userResponse)
    default:
      return given === 0 ? userResponse : null
  }
}

practiceRoutes.post('/sessions/:id/attempts', requireAuth, uuidParam('id', { error: 'Session not found' }), answerBodyLimit, async (c) => {
  const user = c.get('user') as { id: string }
  const sessionId = c.req.param('id')!

  const body = await c.req.json()
  const parsed = submitAttemptSchema.safeParse(body)
  if (!parsed.success) return c.json({ error: 'Invalid request body' }, 400)

  const session = await useCases.getSession.execute(SessionId(sessionId))
  if (!session) return c.json({ error: 'Session not found' }, 404)
  if (session.userId !== user.id) return c.json({ error: 'Forbidden' }, 403)
  if (session.status !== 'active') return c.json({ error: 'Session is no longer active' }, 409)

  // Timer enforcement — domain method encapsulates 10% grace window
  const kata = await useCases.getKataById.execute(session.kataId)
  if (!kata) return c.json({ error: 'Kata not found' }, 404)

  if (session.isExpired(kata.durationMinutes)) {
    throw new SessionExpiredError(sessionId)
  }

  const userResponse = shapedResponse(kata, parsed.data)
  if (userResponse === null) return c.json({ error: 'Invalid request body' }, 400)

  // Store in pendingAttempts for the WebSocket handler (ADR-008)
  const attemptId = crypto.randomUUID()
  pendingAttempts.set(attemptId, { sessionId, userResponse })
  setTimeout(() => pendingAttempts.delete(attemptId), 5 * 60 * 1000)

  return c.json({ attemptId }, 202)
})

// ---------------------------------------------------------------------------
// POST /sessions/:id/run — the kata's tests against the editor's code, before submitting
// ---------------------------------------------------------------------------

const RUN_OUTPUT_MAX = 4000
const runSchema = z.object({ code: z.string().min(1).max(CODE_MAX) })

practiceRoutes.post('/sessions/:id/run', requireAuth, uuidParam('id', { error: 'Session not found' }), kataRunLimiter, answerBodyLimit, async (c) => {
  const user = c.get('user') as { id: string }
  const parsed = runSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ error: 'Invalid request body' }, 400)

  const session = await useCases.getSession.execute(SessionId(c.req.param('id')!))
  if (!session) return c.json({ error: 'Session not found' }, 404)
  if (session.userId !== user.id) return c.json({ error: 'Forbidden' }, 403)
  if (session.status !== 'active') return c.json({ error: 'Session is no longer active' }, 409)

  const kata = await useCases.getKataById.execute(session.kataId)
  if (!kata?.testCode || kata.type !== 'code') return c.json({ error: 'This kata has no tests to run' }, 422)
  if (session.isExpired(kata.durationMinutes)) throw new SessionExpiredError(session.id)

  const result = await executionQueue.enqueue({ language: kata.languages[0] ?? 'javascript', code: parsed.data.code, testCode: kata.testCode })
  return c.json({
    passed: testsPassed(result),
    timedOut: result.timedOut,
    unavailable: result.failure === 'unavailable',
    output: [result.stdout, result.stderr].filter(Boolean).join('\n').trim().slice(0, RUN_OUTPUT_MAX),
  })
})

// ---------------------------------------------------------------------------
// POST /sessions/:id/retry-evaluation — Re-evaluate when LLM failed
// ---------------------------------------------------------------------------

practiceRoutes.post('/sessions/:id/retry-evaluation', requireAuth, uuidParam('id', { error: 'Session not found' }), async (c) => {
  const user = c.get('user') as { id: string }
  const sessionId = c.req.param('id')!

  const session = await useCases.getSession.execute(SessionId(sessionId))
  if (!session) return c.json({ error: 'Session not found' }, 404)
  if (session.userId !== user.id) return c.json({ error: 'Forbidden' }, 403)

  // Only allow retry on sessions with unevaluated attempts
  const lastAttempt = session.attempts.at(-1)
  if (!lastAttempt) return c.json({ error: 'No attempt to retry' }, 400)

  const hasEvaluation = lastAttempt.evaluationResult !== null
  if (hasEvaluation) return c.json({ error: 'Session already has evaluation' }, 409)

  // Delete the failed attempt so the WS handler doesn't count it
  await db.delete(attempts).where(eq(attempts.id, lastAttempt.id))

  // Re-queue the attempt for WebSocket evaluation
  const attemptId = crypto.randomUUID()
  pendingAttempts.set(attemptId, { sessionId, userResponse: lastAttempt.userResponse })
  setTimeout(() => pendingAttempts.delete(attemptId), 5 * 60 * 1000)

  // Reset session to active so the WS handler can process it
  if (session.status === 'failed' || session.status === 'completed') {
    await db
      .update(sessions)
      .set({ status: 'active', completedAt: null })
      .where(eq(sessions.id, sessionId))
  }

  return c.json({ attemptId }, 202)
})

// ---------------------------------------------------------------------------
// POST /cron/reminders — Send daily kata reminders (called by cron)
// ---------------------------------------------------------------------------

const DEFAULT_WEEKLY_GOAL = 3
const WEEKEND_REMINDER_MIN_GOAL = 5

function isRestDay(now: Date, goalWeeklyTarget: number | null, timeZone: string | null): boolean {
  return isWeekend(now, timeZone ?? DEFAULT_TIME_ZONE) && (goalWeeklyTarget ?? DEFAULT_WEEKLY_GOAL) < WEEKEND_REMINDER_MIN_GOAL
}

practiceRoutes.post('/cron/reminders', async (c) => {
  const authHeader = c.req.header('Authorization')
  if (!config.CRON_SECRET || authHeader !== `Bearer ${config.CRON_SECRET}`) {
    return c.json({ error: 'Unauthorized' }, 401)
  }

  const now = new Date()
  const currentHour = now.getUTCHours()

  const eligibleUsers = await db
    .select({
      id: users.id,
      username: users.username,
      email: users.email,
      goalWeeklyTarget: userPreferences.goalWeeklyTarget,
      timeZone: users.timeZone,
    })
    .from(users)
    .leftJoin(userPreferences, eq(userPreferences.userId, users.id))
    .where(
      and(
        eq(users.reminderEnabled, true),
        eq(users.reminderHour, currentHour),
        sql`${users.email} IS NOT NULL`,
        sql`${users.id} NOT IN (
          SELECT user_id FROM sessions
          WHERE DATE(started_at AT TIME ZONE 'UTC' AT TIME ZONE COALESCE(${users.timeZone}, 'UTC'))
            = DATE(${now.toISOString()}::timestamptz AT TIME ZONE COALESCE(${users.timeZone}, 'UTC'))
        )`,
      ),
    )

  const recipients = eligibleUsers.filter((user) => !isRestDay(now, user.goalWeeklyTarget, user.timeZone))

  if (!config.RESEND_API_KEY || !config.RESEND_FROM_EMAIL || recipients.length === 0) {
    return c.json({ sent: 0 })
  }

  const { Resend } = await import('resend')
  const resend = new Resend(config.RESEND_API_KEY)
  let sent = 0

  for (const user of recipients) {
    if (!user.email) continue
    try {
      await resend.emails.send({
        from: config.RESEND_FROM_EMAIL,
        to: user.email,
        subject: 'The dojo is waiting.',
        html: `
          <div style="font-family: 'JetBrains Mono', monospace; background: ${SUMI.page}; color: ${SUMI.primary}; padding: 40px; max-width: 480px;">
            <p style="color: ${SUMI.primary}; font-size: 18px; margin-bottom: 24px;">dojo_</p>
            <p style="color: ${SUMI.secondary}; font-size: 14px; line-height: 1.6;">
              Hey @${user.username}, you haven't done today's kata yet.
            </p>
            <p style="color: ${SUMI.secondary}; font-size: 14px; line-height: 1.6;">
              The streak doesn't build itself.
            </p>
            <a href="${config.WEB_URL}/dashboard" style="display: inline-block; background: ${SUMI.accent}; color: ${SUMI.primary}; padding: 10px 24px; text-decoration: none; font-size: 14px; margin-top: 16px; border-radius: 4px;">
              Enter the dojo →
            </a>
            <p style="color: ${SUMI.secondary}; font-size: 11px; margin-top: 32px;">
              <a href="${config.WEB_URL}/settings" style="color: ${SUMI.secondary};">Turn off reminders</a>
            </p>
          </div>
        `,
      })
      sent++
    } catch (err) {
      log.warn('email.reminder_failed', { targetUserId: user.id, err })
    }
  }

  return c.json({ sent })
})

// ---------------------------------------------------------------------------
// POST /cron/cleanup-errors — Purge stored errors older than N days
// ---------------------------------------------------------------------------

// Keep stored errors for 30 days. The PostgresErrorReporter in S020 was
// designed to let the creator browse historical incidents from /admin;
// kept unbounded the table grows linearly and /admin/errors slows down.
// 30 days covers a full cohort-feedback cycle without bloating the DB.
const ERRORS_RETENTION_DAYS = 30

practiceRoutes.post('/cron/cleanup-errors', async (c) => {
  const authHeader = c.req.header('Authorization')
  if (!config.CRON_SECRET || authHeader !== `Bearer ${config.CRON_SECRET}`) {
    return c.json({ error: 'Unauthorized' }, 401)
  }

  const threshold = new Date(Date.now() - ERRORS_RETENTION_DAYS * 24 * 60 * 60 * 1000)

  const deletedRows = await db
    .delete(errors)
    .where(lt(errors.createdAt, threshold))
    .returning({ id: errors.id })

  const deleted = deletedRows.length
  log.info('cron.cleanup_errors', {
    deleted,
    thresholdIso: threshold.toISOString(),
    retentionDays: ERRORS_RETENTION_DAYS,
  })

  return c.json({ deleted, threshold: threshold.toISOString(), retentionDays: ERRORS_RETENTION_DAYS })
})

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function parseLlmResponse(raw: string): { verdict: string | null; analysis: string; topicsToReview: string[] } {
  try {
    const parsed = JSON.parse(raw) as { verdict?: string; analysis?: string; topicsToReview?: string[] }
    return {
      verdict: parsed.verdict ?? null,
      analysis: parsed.analysis ?? '',
      topicsToReview: parsed.topicsToReview ?? [],
    }
  } catch {
    return { verdict: null, analysis: raw, topicsToReview: [] }
  }
}
