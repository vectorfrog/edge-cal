export interface Env {
  KV: KVNamespace;
  DB: D1Database;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  /** Local part of the confirmation From address (wrangler.toml [vars]). */
  SENDER_LOCAL_PART: string;
  /** Resend API key (secret). Unset disables Resend confirmation emails. */
  RESEND_API_KEY?: string;
}

export interface GoogleTokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  token_type: string;
  scope: string;
}

export interface StoredTokens {
  access_token: string;
  refresh_token: string;
  expires_at: number; // Unix timestamp
}

export interface CalendarEvent {
  start: string; // ISO 8601 timestamp
  end: string;   // ISO 8601 timestamp
}

export interface FreeBusyResponse {
  calendars: {
    [email: string]: {
      busy: CalendarEvent[];
    };
  };
}
