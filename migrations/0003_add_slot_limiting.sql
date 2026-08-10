-- Edge-Cal Slot Limiting Migration
-- Adds premium positioning features to event_types table
-- Created: 2025-01-30

-- =============================================================================
-- SLOT LIMITING COLUMNS
-- =============================================================================
-- These columns control availability display on booking pages to create
-- an exclusive "busy professional" appearance

-- Add max_slots_per_day column
-- NULL = unlimited (show all available slots per day)
-- 1-20 = hard cap per day for premium positioning
ALTER TABLE event_types
ADD COLUMN max_slots_per_day INTEGER DEFAULT NULL
CHECK(max_slots_per_day IS NULL OR (max_slots_per_day >= 1 AND max_slots_per_day <= 20));

-- Add days_forward_limit column
-- Controls rolling availability window (how many days into future)
-- Default: 14 days (current hardcoded behavior)
-- Range: 1-90 days
ALTER TABLE event_types
ADD COLUMN days_forward_limit INTEGER DEFAULT 14
CHECK(days_forward_limit >= 1 AND days_forward_limit <= 90);

-- Add max_days_per_week column
-- NULL = all days (7 days per week shown)
-- 1-7 = limit to N days per week with priority to days with existing bookings
-- Used for cluster-based batching around busy days
ALTER TABLE event_types
ADD COLUMN max_days_per_week INTEGER DEFAULT NULL
CHECK(max_days_per_week IS NULL OR (max_days_per_week >= 1 AND max_days_per_week <= 7));

-- =============================================================================
-- MIGRATION NOTES
-- =============================================================================
-- 1. All columns default to NULL (unlimited) or 14 (current behavior)
-- 2. Existing event types unaffected - backwards compatible
-- 3. CHECK constraints enforce valid ranges at database level
-- 4. No indexes needed - these fields only used in application logic
-- 5. Remember to update src/types.ts EventType interface after running
