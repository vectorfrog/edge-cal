-- Edge-Cal Booking Conflict Index
-- Composite index for the server-side double-booking conflict check:
--   SELECT ... FROM bookings
--   WHERE user_id = ? AND status = 'confirmed' AND start_time < ? AND end_time > ?
-- The single-column indexes from 0001 can't serve this range scan efficiently.

CREATE INDEX IF NOT EXISTS idx_bookings_user_start_time
    ON bookings(user_id, start_time);
