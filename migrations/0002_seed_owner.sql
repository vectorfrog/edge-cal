-- Edge-Cal Seed Data
-- IMPORTANT: Customize this file with YOUR information before running!
-- This creates the initial owner account for your self-hosted deployment.

-- =============================================================================
-- CUSTOMIZE THESE VALUES
-- =============================================================================
-- Replace with your actual information:
-- - id: Keep as is (or use your own UUID)
-- - username: Your desired username (appears in URL: /book/{username}/meeting)
-- - email: Your email address
-- - full_name: Your display name
-- - timezone: Your timezone (IANA format, e.g., 'America/Los_Angeles')

INSERT INTO users (id, username, email, full_name, timezone, role)
VALUES (
    'user_owner_001',
    'yourname',
    'you@example.com',
    'Your Name',
    'America/New_York',
    'owner'
);

-- =============================================================================
-- DEFAULT EVENT TYPE
-- =============================================================================
-- Create a default 30-minute meeting type
-- Customize slug, name, duration as needed

INSERT INTO event_types (id, user_id, slug, name, description, duration_minutes, is_active)
VALUES (
    'evt_owner_001',
    'user_owner_001',
    'meeting',
    '30-Minute Meeting',
    'Quick 30-minute chat',
    30,
    1
);

-- Optional: Add more event types
-- INSERT INTO event_types (id, user_id, slug, name, description, duration_minutes, is_active)
-- VALUES (
--     'evt_owner_002',
--     'user_owner_001',
--     'consult',
--     '1-Hour Consultation',
--     'In-depth consultation session',
--     60,
--     1
-- );

-- =============================================================================
-- DEFAULT AVAILABILITY (Monday-Friday 9am-5pm)
-- =============================================================================
-- Customize your weekly schedule here
-- day_of_week: 0=Sunday, 1=Monday, 2=Tuesday, ..., 6=Saturday
-- start_time/end_time: 24-hour format (e.g., '09:00', '17:00')

INSERT INTO availability_rules (id, user_id, day_of_week, start_time, end_time)
VALUES
    ('avail_001', 'user_owner_001', 1, '09:00', '17:00'),  -- Monday
    ('avail_002', 'user_owner_001', 2, '09:00', '17:00'),  -- Tuesday
    ('avail_003', 'user_owner_001', 3, '09:00', '17:00'),  -- Wednesday
    ('avail_004', 'user_owner_001', 4, '09:00', '17:00'),  -- Thursday
    ('avail_005', 'user_owner_001', 5, '09:00', '17:00');  -- Friday

-- Optional: Add weekend availability
-- INSERT INTO availability_rules (id, user_id, day_of_week, start_time, end_time)
-- VALUES
--     ('avail_006', 'user_owner_001', 6, '10:00', '14:00');  -- Saturday

-- =============================================================================
-- NOTES
-- =============================================================================
-- After running migrations, you'll need to:
-- 1. Visit /oauth/start to connect your Google Calendar
-- 2. Test booking page: /book/{username}/{event_slug}
-- 3. Embed on your website using iframe
