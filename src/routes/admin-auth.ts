/**
 * Admin OAuth routes: login flow and logout.
 *
 * These routes must NOT be behind requireAdmin (they are how a session
 * gets created in the first place).
 */

import { Hono } from 'hono';
import { setCookie, deleteCookie, getCookie } from 'hono/cookie';
import type { Env } from '../types';
import {
  getAuthUrl,
  exchangeCodeForTokens,
  storeTokens,
} from '../oauth';
import { getUserByEmail } from '../db';
import { escapeHtml } from '../html';
import {
  createSession,
  deleteSession,
  SESSION_COOKIE_NAME,
} from '../session';

const router = new Hono<{ Bindings: Env }>();

// Admin OAuth: Start authentication flow
router.get('/admin/auth/start', async (c) => {
  try {
    // Generate CSRF state token
    const state = crypto.randomUUID();

    // Store state in KV with 10 minute expiration
    await c.env.KV.put(`oauth_state:${state}`, 'pending', {
      expirationTtl: 600, // 10 minutes
    });

    // Generate OAuth URL with admin callback
    const redirectUri = new URL('/admin/auth/callback', c.req.url).toString();
    const authUrl = getAuthUrl(c.env.GOOGLE_CLIENT_ID, redirectUri, state);

    return c.redirect(authUrl);
  } catch (error) {
    console.error(JSON.stringify({ msg: 'oauth_start_error', error: String(error) }));
    return c.text('Something went wrong — check the server logs', 500);
  }
});

// Admin OAuth: Handle callback
router.get('/admin/auth/callback', async (c) => {
  const code = c.req.query('code');
  const state = c.req.query('state');

  if (!code || !state) {
    return c.text('Missing authorization code or state', 400);
  }

  try {
    // Validate CSRF state
    const storedState = await c.env.KV.get(`oauth_state:${state}`);
    if (!storedState) {
      return c.text('Invalid or expired state token', 400);
    }

    // Delete used state token
    await c.env.KV.delete(`oauth_state:${state}`);

    // Exchange code for tokens
    const redirectUri = new URL('/admin/auth/callback', c.req.url).toString();
    const tokens = await exchangeCodeForTokens(
      code,
      c.env.GOOGLE_CLIENT_ID,
      c.env.GOOGLE_CLIENT_SECRET,
      redirectUri
    );

    // Get user info from Google to verify email
    const userInfoResponse = await fetch(
      'https://www.googleapis.com/oauth2/v2/userinfo',
      {
        headers: {
          Authorization: `Bearer ${tokens.access_token}`,
        },
      }
    );

    if (!userInfoResponse.ok) {
      return c.text('Failed to fetch user info from Google', 500);
    }

    const userInfo = await userInfoResponse.json<{ email: string }>();
    const email = userInfo.email;

    // Verify that email matches an owner in the database
    const user = await getUserByEmail(c.env.DB, email);

    if (!user) {
      return c.html(`
        <!DOCTYPE html>
        <html>
          <head><title>Access Denied</title></head>
          <body>
            <h1>Access Denied</h1>
            <p>The email <strong>${escapeHtml(email)}</strong> is not authorized to access the admin dashboard.</p>
            <p><a href="/">← Back to home</a></p>
          </body>
        </html>
      `, 403);
    }

    if (user.role !== 'owner') {
      return c.html(`
        <!DOCTYPE html>
        <html>
          <head><title>Access Denied</title></head>
          <body>
            <h1>Access Denied</h1>
            <p>Only owners can access the admin dashboard.</p>
            <p><a href="/">← Back to home</a></p>
          </body>
        </html>
      `, 403);
    }

    // Store OAuth tokens for calendar access
    await storeTokens(c.env, user.id, tokens);

    // Create admin session
    const sessionId = await createSession(c.env.KV, user.id, user.email);

    // Set HttpOnly session cookie.
    // secure is relaxed only for plain-HTTP localhost (wrangler dev) — browsers
    // refuse Secure cookies there and admin login would never stick.
    const devHosts = ['localhost', '127.0.0.1', '[::1]'];
    const isLocalDev = devHosts.includes(new URL(c.req.url).hostname);
    setCookie(c, SESSION_COOKIE_NAME, sessionId, {
      httpOnly: true,
      secure: !isLocalDev,
      sameSite: 'Lax',
      path: '/',
      maxAge: 60 * 60 * 24, // 24 hours
    });

    // Redirect to admin dashboard
    return c.redirect('/admin');
  } catch (error) {
    console.error(JSON.stringify({ msg: 'oauth_callback_error', error: String(error) }));
    return c.text('Something went wrong — check the server logs', 500);
  }
});

// Admin logout
router.get('/admin/logout', async (c) => {
  try {
    // Get session cookie
    const sessionId = getCookie(c, SESSION_COOKIE_NAME);

    // Delete session from KV if it exists
    if (sessionId) {
      await deleteSession(c.env.KV, sessionId);
    }

    // Clear session cookie
    deleteCookie(c, SESSION_COOKIE_NAME, {
      path: '/',
    });

    // Redirect to home
    return c.redirect('/');
  } catch (error) {
    console.error(JSON.stringify({ msg: 'admin_logout_error', error: String(error) }));
    return c.text('Something went wrong — check the server logs', 500);
  }
});

export default router;
