-- Edge-Cal per-event-type confirmation email sender
-- Each embedding site has its own event types, so the event type identifies
-- the site. A non-null sender_domain makes confirmation emails go out from
-- SENDER_LOCAL_PART@sender_domain through Resend. NULL keeps the Google invite.

ALTER TABLE event_types ADD COLUMN sender_domain TEXT;
