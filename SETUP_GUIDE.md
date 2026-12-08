# Edge-Cal Setup Guide

Complete step-by-step guide to deploy your self-hosted scheduling application.

## Prerequisites Checklist

- [ ] Node.js 18 or later installed
- [ ] Cloudflare account created (free tier)
- [ ] Google Cloud account for OAuth
- [ ] Git installed

## Setup Instructions

### 1. Clone and Install Dependencies

```bash
git clone https://github.com/YOUR_USERNAME/edge-cal
cd edge-cal
npm install
```

**Verify**: `node_modules/` directory exists

Optionally run the test suite to confirm the checkout is healthy:

```bash
npm test           # 88 vitest tests
npm run typecheck  # TypeScript type-check
```

(CI runs both automatically via `.github/workflows/ci.yml`.)

### 2. Google OAuth Configuration

#### 2.1 Create OAuth Credentials

1. Visit [Google Cloud Console](https://console.cloud.google.com/apis/credentials)
2. Create new project or select existing
3. Navigate to **APIs & Services** → **Credentials**
4. Click **Create Credentials** → **OAuth client ID**
5. Choose **Web application**
6. Configure redirect URIs:
   - Local: `http://localhost:8787/admin/auth/callback`
   - Production: `https://YOUR-WORKER.workers.dev/admin/auth/callback`
7. Click **Create**
8. Copy **Client ID** and **Client Secret**

**Permissions this app will request** (OAuth scopes: `openid`, `email`, `calendar.readonly`, `calendar.events`):

- Verify your identity/email (for admin login)
- Read Google Calendar (to check availability)
- Create Google Calendar events (to add bookings to your calendar)

#### 2.2 Enable Required Google APIs

1. In Google Cloud Console, go to **APIs & Services** → **Library**
2. Search for **Google Calendar API** and click **Enable** (the only API Edge-Cal needs)

#### 2.3 Create Local Environment File

Create `.dev.vars` in project root:

```bash
GOOGLE_CLIENT_ID="your-client-id.apps.googleusercontent.com"
GOOGLE_CLIENT_SECRET="your-client-secret"
```

**Verify**: `.dev.vars` file exists and contains valid credentials

### 3. Cloudflare Resources Setup

#### 3.1 Create KV Namespace

```bash
npx wrangler kv namespace create KV
```

**Expected output**:

```
🌀 Creating namespace with title "edge-cal-KV"
✨ Success!
Add the following to your configuration file in your kv_namespaces array:
{ binding = "KV", id = "abc123..." }
```

**Action**: Copy the `id` value into the `[[kv_namespaces]]` block in `wrangler.toml`

**Note**: `wrangler.toml` intentionally has no `preview_id` — plain `wrangler dev` uses local storage and doesn't need one. Only if you want `wrangler dev --remote` should you create a separate preview namespace with `npx wrangler kv namespace create KV --preview`.

#### 3.2 Create D1 Database

```bash
npx wrangler d1 create gcal-scheduler
```

**Expected output**:

```
✅ Successfully created DB 'gcal-scheduler' in region WEUR
Created your database using D1's new storage backend.

[[d1_databases]]
binding = "DB"
database_name = "gcal-scheduler"
database_id = "1234abcd-5678-90ef-ghij-klmnopqrstuv"
```

**Action**: Copy the `database_id` and update `wrangler.toml`:

```toml
[[d1_databases]]
binding = "DB"
database_name = "gcal-scheduler"
database_id = "YOUR_DATABASE_ID_HERE"  # Replace this line
```

**Verify**: Run `npx wrangler d1 list` to confirm database exists

### 4. Customize Seed Data

Edit `migrations/0002_seed_owner.sql`:

```sql
INSERT INTO users (id, username, email, full_name, timezone, role)
VALUES (
    'user_owner_001',
    'YOUR_USERNAME',           -- ✏️ Change this
    'your.email@example.com',  -- ✏️ Change this
    'Your Full Name',          -- ✏️ Change this
    'America/New_York',        -- ✏️ Change to your timezone
    'owner'
);

INSERT INTO event_types (id, user_id, slug, name, description, duration_minutes, is_active)
VALUES (
    'evt_owner_001',
    'user_owner_001',
    'meeting',                 -- URL slug (keep or customize)
    '30-Minute Meeting',       -- Display name (customize)
    'Quick 30-minute chat',    -- Description (customize)
    30,                        -- Duration (customize)
    1
);

-- Customize availability (0=Sunday, 1=Monday, ..., 6=Saturday)
INSERT INTO availability_rules (id, user_id, day_of_week, start_time, end_time)
VALUES
    ('avail_001', 'user_owner_001', 1, '09:00', '17:00'),  -- Monday
    ('avail_002', 'user_owner_001', 2, '09:00', '17:00'),  -- Tuesday
    ('avail_003', 'user_owner_001', 3, '09:00', '17:00'),  -- Wednesday
    ('avail_004', 'user_owner_001', 4, '09:00', '17:00'),  -- Thursday
    ('avail_005', 'user_owner_001', 5, '09:00', '17:00');  -- Friday
```

**Important**: The `email` must be the Google account you will log in with, and the `role` must stay `'owner'` — admin login (which is also how the calendar gets connected) only succeeds when the Google account email matches this seeded owner row.

**Timezone Options**: Find yours at [IANA Time Zone Database](https://en.wikipedia.org/wiki/List_of_tz_database_time_zones)

### 5. Run Database Migrations (Local)

Run all four migrations, in order:

```bash
# Create schema
npx wrangler d1 execute gcal-scheduler --file=./migrations/0001_initial_schema.sql --local

# Seed data
npx wrangler d1 execute gcal-scheduler --file=./migrations/0002_seed_owner.sql --local

# Slot limiting columns
npx wrangler d1 execute gcal-scheduler --file=./migrations/0003_add_slot_limiting.sql --local

# Booking conflict index
npx wrangler d1 execute gcal-scheduler --file=./migrations/0004_booking_conflict_index.sql --local
npx wrangler d1 execute gcal-scheduler --file=./migrations/0005_sender_domain.sql --local
```

**Verify schema creation**:

```bash
npx wrangler d1 execute gcal-scheduler --command="SELECT name FROM sqlite_master WHERE type='table'" --local
```

**Expected output**:

```
┌────────────────────────┐
│ name                   │
├────────────────────────┤
│ users                  │
│ calendar_connections   │
│ event_types            │
│ availability_rules     │
│ bookings               │
│ invitations            │
└────────────────────────┘
```

**Verify seed data**:

```bash
npx wrangler d1 execute gcal-scheduler --command="SELECT username, email FROM users" --local
```

**Expected output**:

```
┌──────────┬─────────────────────┐
│ username │ email               │
├──────────┼─────────────────────┤
│ yourname │ your.email@...      │
└──────────┴─────────────────────┘
```

### 6. Test Locally

```bash
npm run dev
```

**Expected output**:

```
⎔ Starting local server...
[wrangler:inf] Ready on http://localhost:8787
```

#### 6.1 Log In as Admin (Connects Google Calendar)

1. Visit http://localhost:8787/admin (or click **"Start OAuth Flow"** on the home page — both go to `/admin/auth/start`)
2. Log in with the Google account whose email matches the owner you seeded in `migrations/0002_seed_owner.sql`
3. Grant permissions when prompted:
   - **View your calendars / manage calendar events** (to check availability and create bookings)
4. You land on the admin dashboard at `/admin`

**Note**: This one login both creates your 24-hour admin session and stores the calendar connection. If you see **"Access Denied"**, the Google account email doesn't match a `role = 'owner'` row in the `users` table.

#### 6.2 Test Booking Page

Visit: http://localhost:8787/book/{YOUR_USERNAME}/meeting

**Expected behavior**:

- Page loads showing available time slots
- Slots are calculated based on your Google Calendar busy times

**If you see "User not found"**:

- Double-check the username in the URL matches `0002_seed_owner.sql`
- Verify seed data was inserted: `npx wrangler d1 execute gcal-scheduler --command="SELECT * FROM users" --local`

#### 6.3 Test Booking Creation

1. Select a time slot on the booking page
2. Fill in guest information:
   - Name: Test User
   - Email: test@example.com
   - Notes: Testing booking
3. Click **"Confirm Booking"**
4. Should redirect to confirmation page

**Verify booking in database**:

```bash
npx wrangler d1 execute gcal-scheduler --command="SELECT * FROM bookings" --local
```

### 7. Deploy to Production

#### 7.1 Run Migrations on Production Database

Run all four migrations, in order:

```bash
# Create schema
npx wrangler d1 execute gcal-scheduler --file=./migrations/0001_initial_schema.sql --remote

# Seed data
npx wrangler d1 execute gcal-scheduler --file=./migrations/0002_seed_owner.sql --remote

# Slot limiting columns
npx wrangler d1 execute gcal-scheduler --file=./migrations/0003_add_slot_limiting.sql --remote

# Booking conflict index
npx wrangler d1 execute gcal-scheduler --file=./migrations/0004_booking_conflict_index.sql --remote
npx wrangler d1 execute gcal-scheduler --file=./migrations/0005_sender_domain.sql --remote
```

**Verify production data**:

```bash
npx wrangler d1 execute gcal-scheduler --command="SELECT username, email FROM users" --remote
```

#### 7.2 Set Production Secrets

`.dev.vars` is local-only. Set the OAuth credentials as Worker secrets (Wrangler prompts you to paste each value):

```bash
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
```

#### 7.3 Deploy Worker

```bash
npm run deploy
```

**Expected output**:

```
Total Upload: XX.XX KiB / gzip: XX.XX KiB
Uploaded edge-cal (X.XX sec)
Published edge-cal (X.XX sec)
  https://edge-cal.YOUR-SUBDOMAIN.workers.dev
```

**Action**: Copy your worker URL

#### 7.4 Update Google OAuth Redirect URI

1. Go to [Google Cloud Console Credentials](https://console.cloud.google.com/apis/credentials)
2. Edit your OAuth 2.0 Client ID
3. Add redirect URI: `https://edge-cal.YOUR-SUBDOMAIN.workers.dev/admin/auth/callback`
4. Save

#### 7.5 Log In as Admin in Production (Connects Google Calendar)

1. Visit `https://edge-cal.YOUR-SUBDOMAIN.workers.dev/admin`
2. Complete the Google login with your seeded owner email (grant the Calendar permissions)
3. Verify you land on the admin dashboard

**Important**: Production OAuth is separate from local development. You must log in again in production to connect the production calendar.

#### 7.6 Test Production Booking Page

Visit: `https://edge-cal.YOUR-SUBDOMAIN.workers.dev/book/{YOUR_USERNAME}/meeting`

**Success criteria**:

- ✅ Page loads in <200ms
- ✅ Available slots displayed
- ✅ Booking form submits successfully
- ✅ Booking appears in database

**Verify production booking**:

```bash
npx wrangler d1 execute gcal-scheduler --command="SELECT guest_name, guest_email, datetime(start_time/1000, 'unixepoch') as start_time FROM bookings ORDER BY created_at DESC LIMIT 5" --remote
```

## Confirmation Emails From Your Own Domain (Optional)

1. In Resend, add a sending subdomain for each site (for example `mail.example.com`).
   Add the DNS records Resend shows and wait until Resend marks it as verified.
2. Create an API key, then run `npx wrangler secret put RESEND_API_KEY`.
   For local dev, add `RESEND_API_KEY=...` to `.dev.vars`.
3. Check `SENDER_LOCAL_PART` in `wrangler.toml` `[vars]`.
4. In the admin dashboard, set **Sender domain** on each event type to that subdomain
   (for example `mail.example.com`). The email comes from `kevin@mail.example.com`.
5. Route inbound mail for the sender address (for example with Cloudflare Email Routing
   on the subdomain). Replies and `.ics` acceptances go to it.

Event types without a sender domain keep the default Google invite.

## Embedding on Your Website

### iframe Embed

```html
<iframe
  src="https://edge-cal.YOUR-SUBDOMAIN.workers.dev/book/{YOUR_USERNAME}/meeting"
  width="100%"
  height="800px"
  frameborder="0"
  style="border-radius: 8px; box-shadow: 0 4px 6px rgba(0,0,0,0.1);"
></iframe>
```

### Custom Domain (Optional)

1. In Cloudflare dashboard, go to **Workers & Pages**
2. Click your worker → **Settings** → **Triggers** → **Custom Domains**
3. Click **Add Custom Domain**
4. Enter your domain (e.g., `cal.yourdomain.com`)
5. Cloudflare will automatically configure DNS
6. Update Google OAuth redirect URI to use custom domain

## Verification Checklist

Use this checklist to verify everything is working:

### Local Development

- [ ] Dependencies installed (`node_modules/` exists)
- [ ] `.dev.vars` file created with valid credentials
- [ ] KV namespace exists (`npx wrangler kv namespace list`)
- [ ] D1 database exists (`npx wrangler d1 list`)
- [ ] Database ID updated in `wrangler.toml`
- [ ] Local migrations ran successfully (all four files)
- [ ] Seed data inserted (verify with SELECT query)
- [ ] Local server starts (`npm run dev`)
- [ ] Admin login works at `/admin` (this also connects Google Calendar)
- [ ] Booking page loads with time slots
- [ ] Can create test booking
- [ ] Booking appears in local database

### Production Deployment

- [ ] Production migrations ran successfully (all four files)
- [ ] Production seed data inserted
- [ ] Production secrets set (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`)
- [ ] Worker deployed successfully
- [ ] Production redirect URI (`/admin/auth/callback`) added to Google Console
- [ ] Production admin login works (connects Google Calendar)
- [ ] Production booking page loads
- [ ] Can create production booking
- [ ] Booking appears in production database
- [ ] Page loads quickly (check the Network tab in your browser dev tools)

## Troubleshooting

### "KV binding not found"

**Cause**: KV namespace not created or ID not updated in `wrangler.toml`

**Fix**:

```bash
npx wrangler kv namespace list
# Verify ID matches wrangler.toml
```

### "D1 binding not found"

**Cause**: Database not created or ID not updated in `wrangler.toml`

**Fix**:

```bash
npx wrangler d1 list
# Copy database_id to wrangler.toml
```

### "User not found"

**Cause**: Seed data not inserted or username mismatch

**Fix**:

```bash
# Check what users exist
npx wrangler d1 execute gcal-scheduler --command="SELECT * FROM users" --local

# Re-run seed migration if needed
npx wrangler d1 execute gcal-scheduler --file=./migrations/0002_seed_owner.sql --local
```

### "Event type not found"

**Cause**: Event type slug doesn't match URL

**Fix**: URL should be `/book/{username}/{slug}` where `slug` matches the `slug` column in `event_types` table

### "OAuth failed: invalid_client"

**Cause**: Client ID/Secret mismatch or redirect URI not configured

**Fix**:

1. Double-check `.dev.vars` credentials
2. Verify redirect URI in Google Console matches exactly
3. Try regenerating client secret if issue persists

### "No availability found"

**Cause**: All time slots are blocked by Google Calendar events

**Fix**:

1. Check your Google Calendar for conflicting events
2. Verify availability rules are set correctly
3. Test with a time range that has free slots

### "Access Denied" on admin login

**Cause**: The Google account email doesn't match the seeded owner

**Fix**:

1. Check what's in the database: `npx wrangler d1 execute gcal-scheduler --command="SELECT email, role FROM users" --local` (or `--remote`)
2. Make sure the `email` matches the Google account you log in with and `role` is `'owner'`
3. Re-run `migrations/0002_seed_owner.sql` after correcting it if needed

### TypeScript Errors

**Cause**: Missing D1Database type

**Fix**: Install Cloudflare Workers types:

```bash
npm install --save-dev @cloudflare/workers-types
```

## Next Steps

Once everything is working:

1. **Add more event types**: Use the admin dashboard at `/admin/event-types`
2. **Tune your schedule**: Adjust availability and slot limiting from the admin dashboard
3. **Customize styling**: Edit the HTML templates in `src/templates/`
4. **Embed the widget**: See README.md "Embedding on Your Website"
5. **Monitor usage**: Check Cloudflare dashboard analytics; Workers Logs are enabled, so `npx wrangler tail` streams structured JSON logs from production

## Support

If you encounter issues not covered in this guide:

1. Check the main [README.md](README.md) for additional documentation
2. Inspect browser console for JavaScript errors
3. Check Cloudflare Workers logs: `npx wrangler tail`
4. Open an issue on GitHub with details

## Success! 🎉

Your self-hosted scheduling application is now live. Share your booking page URL and start accepting appointments!

**Your booking page**: `https://edge-cal.YOUR-SUBDOMAIN.workers.dev/book/{YOUR_USERNAME}/meeting`
