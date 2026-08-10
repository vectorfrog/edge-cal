/**
 * Session Management Module
 *
 * KV-based session storage for admin authentication.
 * Sessions expire after 24 hours.
 */

export const SESSION_COOKIE_NAME = '__session';

const SESSION_DURATION_MS = 24 * 60 * 60 * 1000; // 24 hours

/**
 * Session data stored in KV
 */
export interface SessionData {
  userId: string;
  email: string;
  expiresAt: number; // Unix timestamp in milliseconds
}

/**
 * Creates a new session and stores it in KV
 *
 * @param kv - KV namespace for session storage
 * @param userId - User ID to associate with session
 * @param email - User email to store in session
 * @returns Session ID (UUID)
 */
export async function createSession(
  kv: KVNamespace,
  userId: string,
  email: string
): Promise<string> {
  const sessionId = crypto.randomUUID();
  const expiresAt = Date.now() + SESSION_DURATION_MS;

  const sessionData: SessionData = {
    userId,
    email,
    expiresAt,
  };

  // Store in KV with key format: session:{sessionId}
  // Set TTL to match session expiration (convert ms to seconds)
  await kv.put(
    `session:${sessionId}`,
    JSON.stringify(sessionData),
    { expirationTtl: Math.floor(SESSION_DURATION_MS / 1000) }
  );

  return sessionId;
}

/**
 * Retrieves a session from KV
 *
 * @param kv - KV namespace for session storage
 * @param sessionId - Session ID to retrieve
 * @returns SessionData if valid and not expired, null otherwise
 */
export async function getSession(
  kv: KVNamespace,
  sessionId: string
): Promise<SessionData | null> {
  const key = `session:${sessionId}`;
  const data = await kv.get(key);

  if (!data) {
    return null;
  }

  try {
    const sessionData: SessionData = JSON.parse(data);

    // Check if session has expired
    if (sessionData.expiresAt < Date.now()) {
      // Clean up expired session
      await kv.delete(key);
      return null;
    }

    return sessionData;
  } catch (error) {
    // Invalid JSON in KV, delete corrupted data
    await kv.delete(key);
    return null;
  }
}

/**
 * Deletes a session from KV
 *
 * @param kv - KV namespace for session storage
 * @param sessionId - Session ID to delete
 */
export async function deleteSession(
  kv: KVNamespace,
  sessionId: string
): Promise<void> {
  await kv.delete(`session:${sessionId}`);
}
