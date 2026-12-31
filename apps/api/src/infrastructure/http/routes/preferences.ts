import { eq, sql } from 'drizzle-orm'
import { Hono } from 'hono'
import { z } from 'zod'
import { db } from '../../persistence/drizzle/client'
import { userPreferences, users } from '../../persistence/drizzle/schema'
import { isTimeZone } from '../../../domain/practice/practice-day'
import { requireAuth } from '../middleware/auth'
import type { AppEnv } from '../app-env'

export const preferencesRoutes = new Hono<AppEnv>()

// ---------------------------------------------------------------------------
// GET /preferences — User reminder preferences
// ---------------------------------------------------------------------------

preferencesRoutes.get('/preferences', requireAuth, async (c) => {
  const user = c.get('user') as { id: string }
  const row = await db.query.users.findFirst({ where: eq(users.id, user.id) })
  if (!row) return c.json({ error: 'User not found' }, 404)

  const prefs = await db.query.userPreferences.findFirst({
    where: eq(userPreferences.userId, user.id),
  })

  return c.json({
    reminderEnabled: row.reminderEnabled,
    reminderHour: row.reminderHour,
    email: row.email,
    profilePrivate: row.profilePrivate,
    level: prefs?.level ?? 'mid',
    interests: prefs?.interests ?? [],
    randomness: prefs?.randomness ?? 0.3,
    goalWeeklyTarget: prefs?.goalWeeklyTarget ?? 3,
  })
})

// ---------------------------------------------------------------------------
// PUT /preferences — Update only the fields present in the body
// ---------------------------------------------------------------------------

const preferencesSchema = z.object({
  reminderEnabled: z.boolean().optional(),
  reminderHour: z.number().int().min(0).max(23).optional(),
  email: z.email().optional().nullable(),
  level: z.enum(['junior', 'mid', 'senior']).optional(),
  interests: z.array(z.string()).optional(),
  randomness: z.number().min(0).max(1).optional(),
  goalWeeklyTarget: z.number().int().min(1).max(7).optional(),
  timeZone: z.string().max(64).refine(isTimeZone).optional(),
  profilePrivate: z.boolean().optional(),
})

function presentFields<T extends object>(fields: T) {
  return Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined),
  ) as { [K in keyof T]?: Exclude<T[K], undefined> }
}

// Node also accepts retired names, which make a query fail, and offsets, whose sign Postgres reads the other way.
async function isDatabaseTimeZone(name: string) {
  return (await db.execute(sql`SELECT 1 FROM pg_timezone_names WHERE name = ${name}`)).length > 0
}

preferencesRoutes.put('/preferences', requireAuth, async (c) => {
  const user = c.get('user') as { id: string }
  const body = await c.req.json()
  const parsed = preferencesSchema.safeParse(body)
  if (!parsed.success) return c.json({ error: 'Invalid preferences' }, 400)

  const { level, interests, randomness, goalWeeklyTarget, ...account } = parsed.data
  if (account.timeZone && !(await isDatabaseTimeZone(account.timeZone))) return c.json({ error: 'Invalid preferences' }, 400)
  const userFields = presentFields(account)
  const practiceFields = presentFields({ level, interests, randomness, goalWeeklyTarget })

  if (Object.keys(userFields).length > 0) {
    await db.update(users).set(userFields).where(eq(users.id, user.id))
  }

  if (Object.keys(practiceFields).length > 0) {
    await db
      .insert(userPreferences)
      .values({ userId: user.id, ...practiceFields })
      .onConflictDoUpdate({
        target: userPreferences.userId,
        set: { ...practiceFields, updatedAt: sql`NOW()` },
      })
  }

  return c.json({ ok: true })
})
