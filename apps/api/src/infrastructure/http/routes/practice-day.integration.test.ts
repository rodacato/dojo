import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { eq } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import { Hono } from 'hono'
import postgres from 'postgres'
import { hashSessionToken } from '../../auth/session-token'
import * as schema from '../../persistence/drizzle/schema'

const url = process.env['TEST_DATABASE_URL']
if (process.env['REQUIRE_DB_TESTS'] && !url) {
  throw new Error('REQUIRE_DB_TESTS is set but TEST_DATABASE_URL is not')
}

const { attempts, katas, sessions, users, userSessions, variations } = schema

// Wednesday 21:00 in Mexico City; Thursday in UTC.
const NOW = new Date('2026-12-31T03:00:00Z')

describe.skipIf(!url)('the practice day of a learner in Mexico City', () => {
  const token = randomUUID()
  const userId = randomUUID()
  const username = `day-${userId.slice(0, 8)}`
  const kataId = randomUUID()
  const client = postgres(url ?? '', { max: 2 })
  const db = drizzle(client, { schema })
  let app: Hono

  const call = (path: string, init?: RequestInit) =>
    app.request(path, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } })
  const dashboard = async () =>
    (await (await call('/dashboard')).json()) as {
      streak: number
      todayComplete: boolean
      heatmapData: { date: string; count: number }[]
      weeklyGoal: { completed: number }
    }

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW })
    await migrate(db, { migrationsFolder: join(__dirname, '../../persistence/drizzle/migrations') })
    await db.insert(users).values({ id: userId, githubId: `day-${userId}`, username, avatarUrl: 'https://example.test/a.png' })
    await db.insert(userSessions).values({ userId, tokenHash: hashSessionToken(token), expiresAt: new Date('2027-06-01') })
    await db.insert(katas).values({
      id: kataId, title: 'day kata', description: 'fixture', duration: 5, difficulty: 'easy', category: 'backend',
      type: 'code', status: 'published', ownerRole: 'role', ownerContext: 'context', createdBy: userId, topics: ['indexes'],
    })
    const variationId = randomUUID()
    await db.insert(variations).values({ id: variationId, kataId, ownerRole: 'role', ownerContext: 'context' })
    // 18:30 yesterday and 19:00 today, both already past midnight in UTC.
    for (const startedAt of [new Date('2026-12-30T00:30:00Z'), new Date('2026-12-31T01:00:00Z')]) {
      const sessionId = randomUUID()
      await db.insert(sessions).values({
        id: sessionId, userId, kataId, variationId, body: 'b', status: 'completed', isDaily: true, startedAt, completedAt: startedAt,
      })
      await db.insert(attempts).values({
        id: randomUUID(), sessionId, userResponse: 'x', isFinalEvaluation: true,
        llmResponse: JSON.stringify({ verdict: 'passed', analysis: '', topicsToReview: [] }), submittedAt: startedAt,
      })
    }
    process.env['DATABASE_URL'] = url
    const { dashboardRoutes } = await import('./dashboard')
    const { preferencesRoutes } = await import('./preferences')
    app = new Hono()
    app.route('/', dashboardRoutes)
    app.route('/', preferencesRoutes)
    app.route('/', (await import('./profile')).profileRoutes)
  }, 30_000)

  afterAll(async () => {
    const mine = await db.select({ id: sessions.id }).from(sessions).where(eq(sessions.userId, userId))
    for (const { id } of mine) await db.delete(attempts).where(eq(attempts.sessionId, id))
    await db.delete(sessions).where(eq(sessions.userId, userId))
    await db.delete(variations).where(eq(variations.kataId, kataId))
    await db.delete(katas).where(eq(katas.id, kataId))
    await db.delete(userSessions).where(eq(userSessions.userId, userId))
    await db.delete(users).where(eq(users.id, userId))
    await client.end()
    vi.useRealTimers()
  })

  it('stays in UTC until the browser reports a zone', async () => {
    const { heatmapData } = await dashboard()
    expect(heatmapData.map((d) => d.date).sort()).toEqual(['2026-12-30', '2026-12-31'])
  })

  it.each(["UTC' --", 'VST', '+05:30'])('refuses %s, which Node or Postgres would misread', async (timeZone) => {
    const res = await call('/preferences', { method: 'PUT', body: JSON.stringify({ timeZone }) })
    expect(res.status).toBe(400)
  })

  it('then counts each kata on its local date', async () => {
    const res = await call('/preferences', { method: 'PUT', body: JSON.stringify({ timeZone: 'America/Mexico_City' }) })
    expect(res.status).toBe(200)

    const data = await dashboard()
    expect(data.heatmapData.map((d) => d.date).sort()).toEqual(['2026-12-29', '2026-12-30'])
    expect(data.streak).toBe(2)
    expect(data.todayComplete).toBe(true)
    expect(data.weeklyGoal.completed).toBe(2)
  })

  it("ends the public activity map on the learner's own today", async () => {
    const profile = (await (await call(`/u/${username}`)).json()) as { today: string; heatmapData: { date: string }[] }

    expect(profile.today).toBe('2026-12-30')
    expect(profile.heatmapData.map((d) => d.date)).toContain(profile.today)
  })
})
