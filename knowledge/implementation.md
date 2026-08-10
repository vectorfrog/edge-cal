# Implementation Details

Technical details for AI agents working on this codebase.

## Booking Page UI (src/index.ts)

The booking page is a single HTML page with embedded CSS and JavaScript, served from the `/book/:username/:event` route.

### Layout Structure (12-column grid)

- **Left (columns 1-6)**: Calendar card with month navigation
- **Right (columns 6-13)**: Time slots grid, booking modal

### CSS Architecture

```css
:root {
  --color-primary: #18181b;    /* Deep charcoal */
  --color-accent: #10b981;     /* Emerald green */
  --color-background: #fafaf9; /* Warm off-white */
  --font-display: 'Fraunces', serif;
  --font-body: 'DM Sans', sans-serif;
}
```

### Mobile Responsiveness (max-width: 1024px)

- Switches to flexbox column layout
- Calendar appears first (order: 1)
- Time slots second (order: 2)
- Uses `!important` to override desktop grid positioning

### Modal Implementation

- Backdrop: `position: fixed` with blur effect
- Modal: Slides up with `animation: slideUp 0.3s`
- ESC key closes via `document.addEventListener('keydown')`
- Clicking backdrop closes via `onclick="closeModalOnBackdrop(event)"`
- Body scroll locked when modal open: `document.body.style.overflow = 'hidden'`

## Date Handling

### Slot Date Format

Availability slots use this format (from availability.ts):

```javascript
`${days[date.getDay()]}, ${months[date.getMonth()]} ${date.getDate()}`
// Example: "Monday, February 3"
```

Calendar must match this format exactly for slot lookup.

### Month Navigation Fix

```javascript
function nextMonth() {
  currentMonth.setDate(1);  // CRITICAL: Prevents overflow
  currentMonth.setMonth(currentMonth.getMonth() + 1);
  renderCalendar();
}
```

Without `setDate(1)`, navigating from Jan 30 to Feb would create Feb 30 → Mar 2.

## OAuth Flow

### Token Storage Strategy

```
┌─────────────────┐     ┌──────────────────┐
│   KV Storage    │     │   D1 Database    │
│  (Fast reads)   │     │   (Durable)      │
├─────────────────┤     ├──────────────────┤
│ Access tokens   │     │ Refresh tokens   │
│ (1hr TTL)       │     │ (permanent)      │
└─────────────────┘     └──────────────────┘
```

### Token Refresh Flow (oauth.ts)

1. Check KV for cached access token
2. If valid (>5 min remaining), return it
3. If expired, fetch refresh token from D1
4. Call Google OAuth to refresh
5. Cache new access token in KV
6. Return access token

## Availability Calculation (availability.ts)

```typescript
calculateAvailableSlots(
  busySlots: BusySlot[],      // From Google Calendar API
  rules: AvailabilityRule[],   // From D1 database
  durationMinutes: number,     // From event_type
  daysAhead: number            // Signature default 7; call sites pass days_forward_limit || 14
): AvailableSlot[]
```

1. For each day in range, check if day_of_week matches a rule
2. Generate 30-minute slots within rule's start/end times
3. Filter out slots that overlap with busySlots
4. Filter out slots in the past
5. Return remaining slots

The booking page then runs `applySlotLimits()` (slot-limiting.ts) on the result:
days-forward filter → max-days-per-week selection → cluster-based per-day capping.
This limits what is *displayed*; `POST /api/book` independently re-validates the
submitted slot against the FULL recomputed valid set (pre-limiter) plus a booking
conflict check — see routes/booking.ts and knowledge/architecture.md.

## Google Calendar Integration (calendar.ts)

All calls hardcode calendar `'primary'`. Exports:

```typescript
getFreeBusy(accessToken, calendarId, timeMin: string, timeMax: string)
  // ISO strings; returns { data: FreeBusyResponse, timing: TimingMetrics }
getCalendarList(accessToken)
createCalendarEvent(accessToken, calendarId, event)
  // POSTs with ?sendUpdates=all → Google emails the attendee an invite
  // returns { eventId, htmlLink }
runPerformanceTest(accessToken, calendarId, iterations = 5)
```

## Database Queries (db.ts)

All queries use prepared statements:

```typescript
// Safe - parameterized
db.prepare('SELECT * FROM users WHERE username = ?').bind(username)
```

Key functions:

- `getUserByUsername(db, username)` - For booking page lookup
- `getUserByEmail(db, email)` - Admin login verification
- `getEventType(db, userId, slug)` - For event details (active only)
- `getAllEventTypes(db, userId)` / `getEventTypeById(db, id)` - Admin CRUD
- `createEventType` / `updateEventType` (dynamic partial UPDATE) - Admin CRUD
- `getAvailabilityRules(db, userId)` - For slot calculation
- `replaceAvailabilityRules(db, userId, rules)` - Atomic via db.batch()
- `createBooking(db, bookingData)` - Insert new booking
- `storeRefreshToken(db, userId, token)` - OAuth persistence (upsert on user_id)
- `getRefreshToken(db, userId)` - OAuth retrieval

Full module map (session.ts, admin-middleware.ts, slot-limiting.ts, KV key layout):
see knowledge/architecture.md.
