/**
 * Admin Middleware
 *
 * Protects admin routes by validating session cookies and setting user context.
 */

import type { Context, Next, MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import type { Env } from './types';
import { SESSION_COOKIE_NAME, getSession } from './session';

/**
 * Context variables set by admin middleware
 */
type AdminVariables = {
  userId: string;
  userEmail: string;
};

/**
 * Middleware to protect admin routes with session authentication.
 *
 * Reads the session cookie, validates it against KV store, and sets
 * userId and userEmail in the context. Redirects to /admin/auth/start
 * if session is invalid or missing.
 *
 * Usage:
 * ```typescript
 * app.use('/admin/*', requireAdmin);
 * app.get('/admin/dashboard', (c) => {
 *   const userId = c.get('userId');
 *   const userEmail = c.get('userEmail');
 *   // ... render dashboard
 * });
 * ```
 */
export const requireAdmin: MiddlewareHandler<{
  Bindings: Env;
  Variables: AdminVariables;
}> = async (c, next) => {
  // Read session cookie using Hono's getCookie helper
  const sessionId = getCookie(c, SESSION_COOKIE_NAME);

  // If no session cookie, redirect to auth start
  if (!sessionId) {
    return c.redirect('/admin/auth/start');
  }

  // Validate session
  const session = await getSession(c.env.KV, sessionId);

  // If session is invalid or expired, redirect to auth start
  if (!session) {
    return c.redirect('/admin/auth/start');
  }

  // Set user context variables
  c.set('userId', session.userId);
  c.set('userEmail', session.email);

  // Continue to next middleware/handler
  await next();
};
