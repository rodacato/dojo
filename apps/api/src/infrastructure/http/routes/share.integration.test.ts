import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { eq, inArray } from 'drizzle-orm'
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
const CRAWLER = { 'user-agent': 'facebookexternalhit/1.1' }

describe.skipIf(!url)('sharing a result against Postgres', () => {
  const client = postgres(url ?? '', { max: 2 })
  const db = drizzle(client, { schema })
  let app: Hono

  const owner = { id: randomUUID(), token: randomUUID() }
  const stranger = { id: randomUUID(), token: randomUUID() }
  const username = `share-${owner.id.slice(0, 8)}`
  const kataId = randomUUID()
  const variationId = randomUUID()
  const finished = randomUUID()
  const untouched = randomUUID()
  const active = randomUUID()
  const sessionIds = [finished, untouched, active]

  const as = (who: { token: string }) => ({ Authorization: `Bearer ${who.token}`, 'Content-Type': 'application/json' })
  const share = (who: { token: string }, id: string) =>
    app.request(`/sessions/${id}/share`, { method: 'POST', headers: as(who) })
  const status = async (path: string) => (await app.request(path)).status
  const profileIds = async () => {
    const profile = (await (await app.request(`/u/${username}`)).json()) as { recentSessions: { id: string | null }[] }
    return profile.recentSessions.map((s) => s.id)
  }

  beforeAll(async () => {
    await migrate(db, { migrationsFolder: join(__dirname, '../../persistence/drizzle/migrations') })
    await db.insert(users).values([
      { id: owner.id, githubId: `share-${owner.id}`, username, avatarUrl: 'https://example.test/a.png' },
      { id: stranger.id, githubId: `share-${stranger.id}`, username: `other-${stranger.id.slice(0, 8)}`, avatarUrl: 'https://example.test/a.png' },
    ])
    await db.insert(userSessions).values([owner, stranger].map((who) => ({
      userId: who.id, tokenHash: hashSessionToken(who.token), expiresAt: new Date(Date.now() + 3_600_000),
    })))
    await db.insert(katas).values({
      id: kataId, title: 'shared kata', description: 'fixture', duration: 5, difficulty: 'easy', category: 'backend',
      type: 'review', status: 'published', ownerRole: 'role', ownerContext: 'context', createdBy: owner.id, topics: ['indexes'],
    })
    await db.insert(variations).values({ id: variationId, kataId, ownerRole: 'role', ownerContext: 'context' })
    await db.insert(sessions).values(sessionIds.map((id, i) => ({
      id, userId: owner.id, kataId, variationId, body: '',
      status: { [active]: 'active', [untouched]: 'failed' }[id] ?? 'completed',
      startedAt: new Date(Date.now() - i * 60_000),
      completedAt: id === active ? null : new Date(),
    })))
    await db.insert(attempts).values([finished, untouched].map((sessionId) => ({
      id: randomUUID(), sessionId, userResponse: 'r', isFinalEvaluation: true,
      llmResponse: JSON.stringify({ verdict: 'passed', analysis: '', topicsToReview: [] }),
    })))

    process.env['DATABASE_URL'] = url
    const { practiceRoutes } = await import('./practice')
    const { profileRoutes } = await import('./profile')
    const { preferencesRoutes } = await import('./preferences')
    const { shareRoutes } = await import('./share')
    const { ogRoutes } = await import('./og')
    app = new Hono()
    for (const routes of [practiceRoutes, profileRoutes, preferencesRoutes, shareRoutes, ogRoutes]) app.route('/', routes)
  }, 30_000)

  afterAll(async () => {
    await db.delete(attempts).where(inArray(attempts.sessionId, sessionIds))
    await db.delete(sessions).where(inArray(sessions.id, sessionIds))
    await db.delete(variations).where(eq(variations.id, variationId))
    await db.delete(katas).where(eq(katas.id, kataId))
    await db.delete(userSessions).where(inArray(userSessions.userId, [owner.id, stranger.id]))
    await db.delete(users).where(inArray(users.id, [owner.id, stranger.id]))
    await client.end()
  })

  it('keeps a finished result to its owner until they share it', async () => {
    expect(await status(`/share/${finished}`)).toBe(404)
    expect(await status(`/share/${finished}.png`)).toBe(404)
    expect((await app.request(`/og/kata/${finished}`, { headers: CRAWLER })).status).toBe(302)
    expect(await profileIds()).toEqual([null, null])
  })

  it('lets nobody else share it, nor an unfinished kata', async () => {
    expect((await app.request(`/sessions/${finished}/share`, { method: 'POST' })).status).toBe(401)
    expect((await share(stranger, finished)).status).toBe(403)
    expect((await share(owner, active)).status).toBe(409)
    expect(await status(`/share/${finished}`)).toBe(404)
  })

  it('opens the shared result, and only that one', async () => {
    expect((await share(owner, finished)).status).toBe(200)

    expect(await status(`/share/${finished}`)).toBe(200)
    expect((await app.request(`/og/kata/${finished}`, { headers: CRAWLER })).status).toBe(200)
    expect(await status(`/share/${untouched}`)).toBe(404)
    expect(await profileIds()).toEqual([finished, null])
  })

  it('keeps the verdict of what was not shared off the public profile', async () => {
    const profile = (await (await app.request(`/u/${username}`)).json()) as {
      recentSessions: { verdict: string | null; status: string }[]
    }
    expect(profile.recentSessions.map((s) => [s.verdict, s.status])).toEqual([['passed', 'completed'], [null, 'completed']])
  })

  it('takes a result back when its owner stops sharing it', async () => {
    const unshare = (who: { token: string }) =>
      app.request(`/sessions/${finished}/share`, { method: 'DELETE', headers: as(who) })
    const isShared = async () =>
      ((await (await app.request(`/sessions/${finished}`, { headers: as(owner) })).json()) as { shared: boolean }).shared

    expect((await unshare(stranger)).status).toBe(403)
    expect(await isShared()).toBe(true)
    expect((await unshare(owner)).status).toBe(200)
    expect(await isShared()).toBe(false)
    expect(await status(`/share/${finished}`)).toBe(404)
    expect(await status(`/share/${finished}.png`)).toBe(404)

    await share(owner, finished)
  })

  it('answers for a private profile as for a handle nobody has', async () => {
    const setPrivate = (profilePrivate: boolean) =>
      app.request('/preferences', { method: 'PUT', headers: as(owner), body: JSON.stringify({ profilePrivate }) })
    expect((await setPrivate(true)).status).toBe(200)

    const hidden = await app.request(`/u/${username}`)
    const nobody = await app.request('/u/nobody-has-this-handle')
    expect(hidden.status).toBe(404)
    expect(await hidden.json()).toEqual(await nobody.json())
    expect((await app.request(`/og/u/${username}`, { headers: CRAWLER })).status).toBe(302)
    expect(await status(`/share/${finished}`)).toBe(200)

    await setPrivate(false)
    expect(await status(`/u/${username}`)).toBe(200)
  })
})
