import type { Context } from 'hono'
import { matchedRoutes } from 'hono/route'

const MIDDLEWARE_METHOD = 'ALL'

// routePath() names the caller's own route, which inside a middleware is '/*' even after next().
export function matchedRoute(c: Context): string {
  return matchedRoutes(c).find((route) => route.method !== MIDDLEWARE_METHOD)?.path ?? '/*'
}
