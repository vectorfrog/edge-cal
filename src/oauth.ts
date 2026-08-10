import type { Env, GoogleTokenResponse, StoredTokens } from './types';
import { storeRefreshToken, getRefreshToken } from './db';

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
// Least privilege: request only what the app uses today.
// If/when Gmail-based confirmation emails land, add
// 'https://www.googleapis.com/auth/gmail.send' back and re-connect the calendar.
const SCOPES = [
  'openid',
  'email',
  'https://www.googleapis.com/auth/calendar.readonly',
  'https://www.googleapis.com/auth/calendar.events'
];

/**
 * Generate OAuth authorization URL
 */
export function getAuthUrl(clientId: string, redirectUri: string, state?: string): string {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: SCOPES.join(' '), // Convert array to space-separated string
    access_type: 'offline', // Request refresh token
    prompt: 'select_account consent', // Account chooser + consent screen (consent guarantees a refresh token)
    ...(state && { state }),
  });

  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

/**
 * Exchange authorization code for tokens
 */
export async function exchangeCodeForTokens(
  code: string,
  clientId: string,
  clientSecret: string,
  redirectUri: string
): Promise<GoogleTokenResponse> {
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Token exchange failed: ${error}`);
  }

  return response.json();
}

/**
 * Refresh access token using refresh token
 */
export async function refreshAccessToken(
  refreshToken: string,
  clientId: string,
  clientSecret: string
): Promise<GoogleTokenResponse> {
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: 'refresh_token',
    }),
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Token refresh failed: ${error}`);
  }

  return response.json();
}

/**
 * Store tokens using hybrid approach:
 * - Refresh token in D1 (durable storage for long-lived credentials)
 * - Access token in KV (fast reads, 1hr TTL)
 */
export async function storeTokens(
  env: Env,
  userId: string,
  tokens: GoogleTokenResponse
): Promise<void> {
  // Store refresh token in D1 for durability
  if (tokens.refresh_token) {
    await storeRefreshToken(env.DB, userId, tokens.refresh_token);
  }

  // Store access token in KV for fast reads
  const stored: StoredTokens = {
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token || '', // Keep for backward compat
    expires_at: Date.now() + tokens.expires_in * 1000,
  };

  await env.KV.put(`tokens:${userId}`, JSON.stringify(stored), {
    expirationTtl: 3600, // 1 hour (matches token expiry)
  });
}

/**
 * Get valid access token (refresh if needed)
 * Hybrid approach:
 * 1. Try KV first (fast path)
 * 2. If KV miss or expired, get refresh token from D1
 * 3. Refresh and re-cache in KV
 */
export async function getValidAccessToken(
  env: Env,
  userId: string
): Promise<string | null> {
  // Fast path: Check KV for cached access token
  const tokensJson = await env.KV.get(`tokens:${userId}`);

  if (tokensJson) {
    const tokens: StoredTokens = JSON.parse(tokensJson);

    // If token still valid (with 5 minute buffer), return it
    if (Date.now() < tokens.expires_at - 5 * 60 * 1000) {
      return tokens.access_token;
    }
  }

  // Slow path: Need to refresh token
  // Known benign race: two concurrent requests with an expired cache both
  // refresh and both write KV. Google tolerates refresh-token reuse, so the
  // cost is one wasted round trip; KV has no compare-and-swap to prevent it.
  // Get refresh token from D1 (durable storage)
  const refreshToken = await getRefreshToken(env.DB, userId);

  if (!refreshToken) {
    return null;
  }

  // Refresh access token
  const newTokens = await refreshAccessToken(
    refreshToken,
    env.GOOGLE_CLIENT_ID,
    env.GOOGLE_CLIENT_SECRET
  );

  // Cache new access token in KV
  const stored: StoredTokens = {
    access_token: newTokens.access_token,
    refresh_token: refreshToken,
    expires_at: Date.now() + newTokens.expires_in * 1000,
  };

  await env.KV.put(`tokens:${userId}`, JSON.stringify(stored), {
    expirationTtl: 3600, // 1 hour
  });

  return newTokens.access_token;
}
