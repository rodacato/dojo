import { sql } from 'drizzle-orm'
import { attempts, sessions } from '../../persistence/drizzle/schema'

/**
 * Verdict subquery — extracts the verdict string from the final evaluated attempt.
 * Use as a select field: `verdict: verdictSubquery()`
 */
export function verdictSubquery() {
  return sql<string | null>`(
    SELECT ${attempts.llmResponse}::jsonb->>'verdict'
    FROM ${attempts}
    WHERE ${attempts.sessionId} = ${sessions.id} AND ${attempts.isFinalEvaluation} = true
    LIMIT 1
  )`
}
