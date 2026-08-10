/**
 * Edge-Cal — self-hosted Calendly alternative on Cloudflare Workers.
 *
 * Route modules live in src/routes/, HTML templates in src/templates/.
 *
 * Registration order matters:
 * 1. Public routes (home/debug, booking) are registered first.
 * 2. Admin auth routes (/admin/auth/*, /admin/logout) are registered
 *    BEFORE the requireAdmin middleware so they are never gated by it.
 * 3. requireAdmin is applied once to /admin/*, then the protected admin
 *    routers are mounted.
 */

import { Hono } from 'hono';
import type { Env } from './types';
import { escapeHtml } from './html';
import { requireAdmin } from './admin-middleware';
import debugRoutes from './routes/debug';
import bookingRoutes from './routes/booking';
import adminAuthRoutes from './routes/admin-auth';
import adminEventTypesRoutes from './routes/admin-event-types';
import adminAvailabilityRoutes from './routes/admin-availability';

const app = new Hono<{ Bindings: Env }>();

// Global error handler: log details server-side, return a generic response.
app.onError((err, c) => {
  console.error(
    JSON.stringify({
      msg: 'unhandled_error',
      path: c.req.path,
      method: c.req.method,
      error: String(err),
      stack: err instanceof Error ? err.stack : undefined,
    })
  );

  if (c.req.path.startsWith('/api')) {
    return c.json({ error: 'Internal server error' }, 500);
  }

  return c.html(
    `<!DOCTYPE html>
    <html>
      <head><title>Server Error</title></head>
      <body>
        <h1>Something went wrong</h1>
        <p>An unexpected error occurred. Please try again later.</p>
        <p><a href="/">&larr; Back to home</a></p>
      </body>
    </html>`,
    500
  );
});

// Global 404 handler.
app.notFound((c) => {
  if (c.req.path.startsWith('/api')) {
    return c.json({ error: 'Not found' }, 404);
  }

  return c.html(
    `<!DOCTYPE html>
    <html>
      <head><title>Not Found</title></head>
      <body>
        <h1>Page not found</h1>
        <p><a href="/">&larr; Back to home</a></p>
      </body>
    </html>`,
    404
  );
});

// Legacy OAuth shims. The old unauthenticated /oauth/* flow was removed
// (calendar hijack — see AUDIT.md #1), but existing deployments have
// /oauth/callback whitelisted in their Google OAuth client. /oauth/start
// forwards to the safe admin flow; /oauth/callback explains the one-time
// Google-console change instead of dead-404ing upgraders.
app.get('/oauth/start', (c) => c.redirect('/admin/auth/start', 301));
app.get('/oauth/callback', (c) => {
  const newRedirectUri = new URL('/admin/auth/callback', c.req.url).toString();
  return c.html(
    `<!DOCTYPE html>
    <html>
      <head><title>OAuth flow moved</title></head>
      <body>
        <h1>This OAuth flow has moved</h1>
        <p>Calendar connection now happens through the admin login. One-time fix:</p>
        <ol>
          <li>In Google Cloud Console &rarr; APIs &amp; Services &rarr; Credentials,
              add this authorized redirect URI: <code>${escapeHtml(newRedirectUri)}</code></li>
          <li>Then <a href="/admin/auth/start">connect via admin login</a>.</li>
        </ol>
      </body>
    </html>`,
    410
  );
});

// Public: home page + gated /test/* and /debug/* endpoints
app.route('/', debugRoutes);

// Public: booking page, booking API, confirmation
app.route('/', bookingRoutes);

// Public: admin OAuth flow and logout (must come before requireAdmin)
app.route('/', adminAuthRoutes);

// Protected admin routes: session middleware applied once for /admin/*
app.use('/admin/*', requireAdmin);
app.route('/', adminEventTypesRoutes);
app.route('/', adminAvailabilityRoutes);

export default app;
