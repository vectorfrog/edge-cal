/**
 * Home page and debug/test routes.
 *
 * The home page (/) is public. The /test/* and /debug/* endpoints are
 * gated behind requireAdmin.
 */

import { Hono } from 'hono';
import type { Env } from '../types';
import { getValidAccessToken } from '../oauth';
import {
  getFreeBusy,
  getCalendarList,
  runPerformanceTest,
} from '../calendar';
import { requireAdmin } from '../admin-middleware';
import { escapeHtml } from '../html';

const router = new Hono<{
  Bindings: Env;
  Variables: { userId: string; userEmail: string };
}>();

// Home page with test links
router.get('/', (c) => {
  return c.html(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>Edge-Cal</title>
        <style>
          body {
            font-family: system-ui, -apple-system, sans-serif;
            max-width: 800px;
            margin: 50px auto;
            padding: 0 20px;
            line-height: 1.6;
          }
          h1 { color: #333; }
          a {
            display: inline-block;
            padding: 10px 20px;
            background: #4285f4;
            color: white;
            text-decoration: none;
            border-radius: 4px;
            margin: 10px 0;
          }
          a:hover { background: #357ae8; }
          .info {
            background: #f5f5f5;
            padding: 15px;
            border-radius: 4px;
            margin: 20px 0;
          }
          code {
            background: #e0e0e0;
            padding: 2px 6px;
            border-radius: 3px;
            font-family: monospace;
          }
        </style>
      </head>
      <body>
        <h1>Edge-Cal</h1>

        <div class="info">
          Self-hosted scheduling on Cloudflare Workers. Your public booking page
          lives at <code>/book/{username}/{event-slug}</code> using the values
          seeded in <code>migrations/0002_seed_owner.sql</code>.
        </div>

        <h2>First-time setup</h2>
        <ol>
          <li>Create OAuth credentials at <a href="https://console.cloud.google.com/apis/credentials" target="_blank">Google Cloud Console</a> and enable the Google Calendar API</li>
          <li>Add redirect URI: <code>${escapeHtml(new URL('/admin/auth/callback', c.req.url).toString())}</code></li>
          <li>Add credentials to <code>.dev.vars</code> (local) or <code>wrangler secret</code> (production)</li>
          <li>Log in below with the Google account matching your seeded owner email — this also connects your calendar</li>
        </ol>

        <h2>⚙️ Admin Dashboard</h2>
        <a href="/admin" style="background: #10b981;">Admin Dashboard</a><br>
        <p style="margin-top: 10px; color: #666; font-size: 14px;">
          Log in, manage event types and availability. (Login doubles as calendar connect.)
        </p>

        <h2>Diagnostics (admin only)</h2>
        <a href="/test/calendars">List Calendars</a><br>
        <a href="/test/freebusy">FreeBusy Check</a><br>
        <a href="/test/performance">API Performance Test</a><br>
        <a href="/debug/tokens">Token Status</a>
      </body>
    </html>
  `);
});

// Test: List calendars
router.get('/test/calendars', requireAdmin, async (c) => {
  const userId = c.get('userId');
  const accessToken = await getValidAccessToken(c.env, userId);

  if (!accessToken) {
    return c.html(`
      <h1>Not authenticated</h1>
      <p><a href="/admin/auth/start">Start OAuth flow</a></p>
    `);
  }

  try {
    const result = await getCalendarList(accessToken);

    return c.json({
      success: true,
      timing: result.timing,
      calendars: result.data.items?.map((cal: any) => ({
        id: cal.id,
        summary: cal.summary,
        primary: cal.primary,
      })),
    });
  } catch (error) {
    console.error(JSON.stringify({ msg: 'test_calendars_error', error: String(error) }));
    return c.json({ success: false, error: 'Something went wrong — check the server logs' }, 500);
  }
});

// Test: FreeBusy query
router.get('/test/freebusy', requireAdmin, async (c) => {
  const userId = c.get('userId');
  const accessToken = await getValidAccessToken(c.env, userId);

  if (!accessToken) {
    return c.json({ error: 'Not authenticated. Visit /admin/auth/start' }, 401);
  }

  try {
    const calendarId = c.req.query('calendar') || 'primary';
    const timeMin = new Date().toISOString();
    const timeMax = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

    const result = await getFreeBusy(accessToken, calendarId, timeMin, timeMax);

    return c.json({
      success: true,
      timing: result.timing,
      query: { calendarId, timeMin, timeMax },
      busySlots: result.data.calendars[calendarId]?.busy || [],
    });
  } catch (error) {
    console.error(JSON.stringify({ msg: 'test_freebusy_error', error: String(error) }));
    return c.json({ success: false, error: 'Something went wrong — check the server logs' }, 500);
  }
});

// Test: Performance benchmark
router.get('/test/performance', requireAdmin, async (c) => {
  const userId = c.get('userId');
  const accessToken = await getValidAccessToken(c.env, userId);

  if (!accessToken) {
    return c.json({ error: 'Not authenticated. Visit /admin/auth/start' }, 401);
  }

  try {
    const calendarId = c.req.query('calendar') || 'primary';
    const iterations = Math.min(20, Math.max(1, parseInt(c.req.query('iterations') || '5', 10) || 5));

    const result = await runPerformanceTest(accessToken, calendarId, iterations);

    return c.json({
      success: true,
      test: {
        calendarId,
        iterations,
      },
      stats: result.stats,
      timings: result.timings,
    });
  } catch (error) {
    console.error(JSON.stringify({ msg: 'test_performance_error', error: String(error) }));
    return c.json({ success: false, error: 'Something went wrong — check the server logs' }, 500);
  }
});

// Debug: Check token status
router.get('/debug/tokens', requireAdmin, async (c) => {
  const userId = c.get('userId');
  const tokensJson = await c.env.KV.get(`tokens:${userId}`);

  if (!tokensJson) {
    return c.json({ exists: false, message: 'No tokens found' });
  }

  const tokens = JSON.parse(tokensJson);
  const expiresIn = Math.max(0, tokens.expires_at - Date.now());
  const expiresInMinutes = Math.floor(expiresIn / 1000 / 60);

  return c.json({
    exists: true,
    userId,
    hasAccessToken: !!tokens.access_token,
    hasRefreshToken: !!tokens.refresh_token,
    expiresAt: new Date(tokens.expires_at).toISOString(),
    expiresInMinutes,
    isExpired: Date.now() >= tokens.expires_at,
  });
});

export default router;
