import type { FreeBusyResponse } from "./types";

const CALENDAR_API_BASE = "https://www.googleapis.com/calendar/v3";

export interface TimingMetrics {
  start: number;
  end: number;
  duration: number;
  timestamp: string;
}

/**
 * Fetch free/busy information for a calendar
 */
export async function getFreeBusy(
  accessToken: string,
  calendarId: string,
  timeMin: string,
  timeMax: string,
): Promise<{ data: FreeBusyResponse; timing: TimingMetrics }> {
  const start = Date.now();

  const response = await fetch(`${CALENDAR_API_BASE}/freeBusy`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      timeMin,
      timeMax,
      items: [{ id: calendarId }],
    }),
  });

  const end = Date.now();

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`FreeBusy API failed: ${response.status} ${error}`);
  }

  const data = (await response.json()) as FreeBusyResponse;

  return {
    data,
    timing: {
      start,
      end,
      duration: end - start,
      timestamp: new Date().toISOString(),
    },
  };
}

/**
 * Get user's calendar list
 */
export async function getCalendarList(
  accessToken: string,
): Promise<{ data: any; timing: TimingMetrics }> {
  const start = Date.now();

  const response = await fetch(`${CALENDAR_API_BASE}/users/me/calendarList`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  const end = Date.now();

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Calendar list API failed: ${response.status} ${error}`);
  }

  const data = await response.json();

  return {
    data,
    timing: {
      start,
      end,
      duration: end - start,
      timestamp: new Date().toISOString(),
    },
  };
}

/**
 * Create a calendar event
 */
export async function createCalendarEvent(
  accessToken: string,
  calendarId: string,
  event: {
    summary: string;
    description?: string;
    start: { dateTime: string; timeZone: string };
    end: { dateTime: string; timeZone: string };
    attendees?: Array<{ email: string; displayName?: string }>;
  },
  // "all" makes Google email attendees. "none" is used when we send our own email.
  sendUpdates: "all" | "none" = "all",
): Promise<{ eventId: string; htmlLink: string }> {
  const response = await fetch(
    `${CALENDAR_API_BASE}/calendars/${encodeURIComponent(calendarId)}/events?sendUpdates=${sendUpdates}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(event),
    },
  );

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Create event API failed: ${response.status} ${error}`);
  }

  const data = (await response.json()) as { id: string; htmlLink: string };

  return {
    eventId: data.id,
    htmlLink: data.htmlLink,
  };
}

/**
 * Test multiple API calls to measure consistency
 */
export async function runPerformanceTest(
  accessToken: string,
  calendarId: string,
  iterations: number = 5,
): Promise<{
  timings: TimingMetrics[];
  stats: {
    min: number;
    max: number;
    avg: number;
    p50: number;
    p95: number;
  };
}> {
  const timings: TimingMetrics[] = [];
  const timeMin = new Date().toISOString();
  const timeMax = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

  for (let i = 0; i < iterations; i++) {
    const result = await getFreeBusy(accessToken, calendarId, timeMin, timeMax);
    timings.push(result.timing);

    // Small delay between requests
    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  const durations = timings.map((t) => t.duration).sort((a, b) => a - b);
  const sum = durations.reduce((a, b) => a + b, 0);

  return {
    timings,
    stats: {
      min: Math.min(...durations),
      max: Math.max(...durations),
      avg: sum / durations.length,
      p50: durations[Math.floor(durations.length * 0.5)],
      p95: durations[Math.floor(durations.length * 0.95)],
    },
  };
}
