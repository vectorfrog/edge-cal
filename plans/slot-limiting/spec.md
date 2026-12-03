# Slot Limiting Spec

> Status: Approved
> Created: 2025-01-30

## Goals

- Add `max_slots_per_day` field to event types for premium positioning
- Add `days_forward_limit` to control rolling availability window
- Add `max_days_per_week` to limit which days appear available (cluster around busy days)
- Select which slots to display per day with an even spread (changed from cluster-based batching on 2026-12-03)
- Show slots near existing calendar bookings to create authentic "busy professional" appearance
- Integrate settings into existing admin event type edit form

## Boundaries

- **Per-event-type only** — no global limits
- **Hard limit** — slots are hidden, not just visually de-emphasized
- **No UI indication** — bookers don't see "limited availability" messaging (just fewer slots)
- **Existing events unaffected** — NULL default means unlimited for current event types

## Interface

### Database Schema

```sql
ALTER TABLE event_types ADD COLUMN max_slots_per_day INTEGER DEFAULT NULL;
-- NULL = unlimited (show all available slots per day)
-- 1-20 = hard cap per day

ALTER TABLE event_types ADD COLUMN days_forward_limit INTEGER DEFAULT 14;
-- How many days into future to show availability
-- Default: 14 days (current hardcoded value)
-- Range: 1-90 days

ALTER TABLE event_types ADD COLUMN max_days_per_week INTEGER DEFAULT NULL;
-- NULL = all days (7 days per week)
-- 1-7 = limit to N days per week with priority to days with existing bookings
```

### Slot Selection Algorithm

**Step 1: Calculate available slots** (existing logic)

- Use `days_forward_limit` instead of hardcoded 14 days
- Returns all slots across N days

**Step 2: Apply max_days_per_week limit** (if set)

- Group slots by week (Sun-Sat)
- For each week:
  - Count days with existing Google Calendar bookings
  - If bookings exist on ≤ max_days_per_week days: keep those days, fill remaining slots from other days
  - If bookings exist on > max_days_per_week days: keep only the N busiest days
  - If no bookings: select N days evenly distributed across week (e.g., Mon/Wed/Fri for max=3)
- Remove all slots from non-selected days

**Step 3: Apply max_slots_per_day limit** (if set)

- **Owner decision 2026-12-03:** changed from cluster-based selection (near bookings or in the 10am-2pm window, random sampling) to an even spread.
- For each remaining day with more slots than `max_slots_per_day`:
  - Sort the day's slots by start time
  - Keep exactly `max_slots_per_day` slots at indices `round(i * (n-1) / (m-1))`, so the first and last slots stay (n = slots, m = limit)
  - If m = 1, keep the middle slot
  - Prefer picks that do not overlap when enough non-overlapping slots exist
- Days with `max_slots_per_day` or fewer slots keep all slots
- The result is deterministic and ignores existing bookings

**Step 4: Return limited slot array**

### Admin UI

**Location:** Event type edit form (`/admin/event-types/:id/edit`)

**Placement:** After `duration_minutes` field, before `is_active` toggle

**Section:** "Availability Limits" (new collapsible section or fieldset)

**Fields:**

```
1. Days Forward Limit
   Type: Number input (min: 1, max: 90, step: 1)
   Default: 14
   Help text: "How many days into the future to show availability."

2. Maximum Days Per Week
   Type: Number input (min: 1, max: 7, step: 1)
   Placeholder: "All days (7)"
   Help text: "Limit to N days per week. Prioritizes days with existing bookings."

3. Maximum Slots Per Day
   Type: Number input (min: 1, max: 20, step: 1)
   Placeholder: "Unlimited"
   Help text: "Limit visible time slots per day. Leave empty for unlimited."
```

## Expected Behavior

### Happy Path: Full Premium Setup

**Event Type Settings:**

- days_forward_limit = 7 (only 1 week ahead)
- max_days_per_week = 3 (only 3 days per week)
- max_slots_per_day = 2 (only 2 slots per day)

**Scenario:**

1. User visits `/book/yourname/consulting` on Monday
2. System calculates slots for next 7 days (Mon-Sun)
3. Google Calendar shows existing bookings: Tuesday 2pm, Thursday 3pm
4. System selects 3 days: Tuesday (has booking), Thursday (has booking), Friday (distributed fill)
5. For Tuesday: Shows 2 slots near 2pm (1:00pm, 3:00pm)
6. For Thursday: Shows 2 slots near 3pm (2:00pm, 4:00pm)
7. For Friday: Shows 2 slots in preferred window (11:00am, 12:00pm)
8. Booking page shows only 6 total slots across 3 days
9. Appears highly exclusive and intentionally scheduled

### Happy Path: Days Forward Limit Only

**Event Type Settings:**

- days_forward_limit = 5 (rolling 5-day window)
- max_days_per_week = NULL (all days)
- max_slots_per_day = NULL (unlimited slots)

**Scenario:**

1. User visits booking page
2. System shows all available slots for next 5 days only
3. Creates urgency: "Need to book soon, limited window"

### Happy Path: Max Days Per Week Only

**Event Type Settings:**

- days_forward_limit = 14 (default)
- max_days_per_week = 3 (Mon/Wed/Fri pattern)
- max_slots_per_day = NULL (unlimited slots per day)

**Scenario:**

1. User visits booking page
2. System shows slots on 3 days per week
3. Google Calendar has meetings on Tue/Thu
4. System shows: Tue (busy day), Thu (busy day), Mon (distributed)
5. All slots on those 3 days are visible

### Edge Cases

- **Fewer slots than limit**: If only 2 slots available and max=5, show 2 (no padding)
- **Existing bookings / all-day events**: Do not affect `max_slots_per_day` selection (even spread only)
- **max_slots_per_day = 1**: Show the middle slot of the day
- **More busy days than max_days_per_week**: Show N busiest days (most bookings per day)
- **No bookings entire week + max_days_per_week = 3**: Evenly distribute (Mon/Wed/Fri)
- **Week boundary edge**: If days_forward_limit spans 2 weeks, apply max_days_per_week to each week independently

### Error Cases

- **Invalid max_slots_per_day**: Form validates 1-20 range, rejects 0 or >20
- **Invalid days_forward_limit**: Form validates 1-90 range
- **Invalid max_days_per_week**: Form validates 1-7 range
- **Non-integer input**: Form enforces integer input for all fields
- **Google Calendar API failure**: Fall back to sequential selection (first N slots, evenly distributed days)

## Performance Considerations

- Google Calendar busy times already fetched for availability calculation
- Reuse existing busy data rather than additional API call
- Slot limiting happens server-side before JSON serialization
- No additional database queries needed (all three fields loaded with event type)
- Day-level filtering before slot-level filtering minimizes processing

## Open Questions

None — all resolved in brainstorming.
