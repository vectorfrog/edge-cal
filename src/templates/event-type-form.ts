/**
 * Admin event type form templates.
 *
 * NOTE: The "new" and "edit" forms are near-duplicates but are NOT
 * field-for-field equivalent, so both are kept as separate functions:
 * - new form fields: name, slug, duration_minutes, sender_domain, description
 * - edit form fields: name, slug, duration_minutes, days_forward_limit,
 *   max_days_per_week, max_slots_per_day, sender_domain, description, is_active
 * The edit form also styles <select> elements and uses different
 * titles, form actions, and button labels.
 */

import type { EventType } from '../db';
import { escapeHtml } from '../html';

export function newEventTypeForm(error: string | undefined): string {
  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>New Event Type - Admin</title>
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,200;9..144,700&family=DM+Sans:wght@400;500;700&display=swap" rel="stylesheet">
        <style>
          * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
          }

          :root {
            --color-primary: #18181b;
            --color-accent: #10b981;
            --color-background: #fafaf9;
            --color-surface: #ffffff;
            --color-text: #18181b;
            --color-text-muted: #71717a;
            --color-border: #e4e4e7;
            --color-hover: #f4f4f5;
            --font-display: 'Fraunces', serif;
            --font-body: 'DM Sans', sans-serif;
          }

          @keyframes fadeInUp {
            from {
              opacity: 0;
              transform: translateY(20px);
            }
            to {
              opacity: 1;
              transform: translateY(0);
            }
          }

          body {
            font-family: var(--font-body);
            background: var(--color-background);
            color: var(--color-text);
            line-height: 1.6;
            background-image:
              radial-gradient(at 80% 20%, rgba(16, 185, 129, 0.08), transparent 50%),
              radial-gradient(at 20% 80%, rgba(24, 24, 27, 0.05), transparent 50%);
            min-height: 100vh;
          }

          .container {
            max-width: 800px;
            margin: 0 auto;
            padding: 60px 24px;
            animation: fadeInUp 0.8s ease-out;
          }

          .back-link {
            color: var(--color-text-muted);
            text-decoration: none;
            font-size: 14px;
            font-weight: 500;
            display: inline-flex;
            align-items: center;
            gap: 6px;
            margin-bottom: 32px;
            transition: all 0.3s ease;
          }

          .back-link:hover {
            color: var(--color-accent);
            transform: translateX(-4px);
          }

          h1 {
            font-family: var(--font-display);
            font-size: 42px;
            font-weight: 700;
            letter-spacing: -0.02em;
            margin-bottom: 48px;
            line-height: 1.1;
          }

          .flash-error {
            padding: 16px 20px;
            border-radius: 10px;
            margin-bottom: 32px;
            background: #fee2e2;
            color: #991b1b;
            border: 2px solid #ef4444;
            font-weight: 500;
          }

          .card {
            background: var(--color-surface);
            border-radius: 16px;
            padding: 40px;
            box-shadow:
              0 1px 2px rgba(0, 0, 0, 0.04),
              0 4px 8px rgba(0, 0, 0, 0.04),
              0 12px 24px rgba(0, 0, 0, 0.06);
          }

          .form-group {
            margin-bottom: 24px;
          }

          label {
            display: block;
            font-weight: 700;
            font-size: 14px;
            margin-bottom: 8px;
            color: var(--color-text);
          }

          .label-optional {
            color: var(--color-text-muted);
            font-weight: 400;
          }

          input, textarea {
            width: 100%;
            padding: 12px 16px;
            border: 2px solid var(--color-border);
            border-radius: 10px;
            font-size: 15px;
            font-family: var(--font-body);
            background: var(--color-surface);
            color: var(--color-text);
            transition: all 0.2s ease;
          }

          input:focus, textarea:focus {
            outline: none;
            border-color: var(--color-accent);
            box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.1);
          }

          textarea {
            resize: vertical;
            min-height: 100px;
          }

          .help-text {
            font-size: 13px;
            color: var(--color-text-muted);
            margin-top: 6px;
          }

          .button-group {
            display: flex;
            gap: 12px;
            margin-top: 32px;
          }

          .btn {
            padding: 14px 24px;
            border-radius: 10px;
            font-size: 15px;
            font-weight: 600;
            text-decoration: none;
            transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
            border: none;
            cursor: pointer;
            flex: 1;
          }

          .btn-primary {
            background: var(--color-accent);
            color: white;
          }

          .btn-primary:hover {
            background: #059669;
            transform: translateY(-1px);
            box-shadow: 0 4px 12px rgba(16, 185, 129, 0.3);
          }

          .btn-secondary {
            background: var(--color-surface);
            color: var(--color-text);
            border: 2px solid var(--color-border);
          }

          .btn-secondary:hover {
            background: var(--color-hover);
            border-color: var(--color-text);
          }
        </style>
      </head>
      <body>
        <div class="container">
          <a href="/admin/event-types" class="back-link">← Back to Event Types</a>

          <h1>New Event Type</h1>

          ${error ? `<div class="flash-error">${escapeHtml(error)}</div>` : ''}

          <div class="card">
            <form method="POST" action="/admin/event-types">
              <div class="form-group">
                <label for="name">Name *</label>
                <input type="text" id="name" name="name" required placeholder="30-Minute Meeting">
              </div>

              <div class="form-group">
                <label for="slug">Slug *</label>
                <input type="text" id="slug" name="slug" required placeholder="meeting" pattern="[a-z0-9-]+">
                <div class="help-text">Lowercase letters, numbers, and hyphens only. Used in booking URLs.</div>
              </div>

              <div class="form-group">
                <label for="duration_minutes">Duration (minutes) *</label>
                <input type="number" id="duration_minutes" name="duration_minutes" required min="1" value="30">
              </div>

              <div class="form-group">
                <label for="sender_domain">Sender domain <span class="label-optional">(optional)</span></label>
                <input type="text" id="sender_domain" name="sender_domain" placeholder="example.com" pattern="[a-z0-9\-]+(\.[a-z0-9\-]+)+">
                <div class="help-text">Confirmation emails come from this domain through Resend. Verify it in Resend first. Leave empty to use Google invites.</div>
              </div>

              <div class="form-group">
                <label for="description">Description <span class="label-optional">(optional)</span></label>
                <textarea id="description" name="description" placeholder="A brief call to discuss..."></textarea>
              </div>

              <div class="button-group">
                <a href="/admin/event-types" class="btn btn-secondary">Cancel</a>
                <button type="submit" class="btn btn-primary">Create Event Type</button>
              </div>
            </form>
          </div>
        </div>
      </body>
    </html>
  `;
}

export function editEventTypeForm(eventType: EventType, error: string | undefined): string {
  return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <title>Edit Event Type - Admin</title>
          <link rel="preconnect" href="https://fonts.googleapis.com">
          <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
          <link href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,200;9..144,700&family=DM+Sans:wght@400;500;700&display=swap" rel="stylesheet">
          <style>
            * {
              margin: 0;
              padding: 0;
              box-sizing: border-box;
            }

            :root {
              --color-primary: #18181b;
              --color-accent: #10b981;
              --color-background: #fafaf9;
              --color-surface: #ffffff;
              --color-text: #18181b;
              --color-text-muted: #71717a;
              --color-border: #e4e4e7;
              --color-hover: #f4f4f5;
              --font-display: 'Fraunces', serif;
              --font-body: 'DM Sans', sans-serif;
            }

            @keyframes fadeInUp {
              from {
                opacity: 0;
                transform: translateY(20px);
              }
              to {
                opacity: 1;
                transform: translateY(0);
              }
            }

            body {
              font-family: var(--font-body);
              background: var(--color-background);
              color: var(--color-text);
              line-height: 1.6;
              background-image:
                radial-gradient(at 80% 20%, rgba(16, 185, 129, 0.08), transparent 50%),
                radial-gradient(at 20% 80%, rgba(24, 24, 27, 0.05), transparent 50%);
              min-height: 100vh;
            }

            .container {
              max-width: 800px;
              margin: 0 auto;
              padding: 60px 24px;
              animation: fadeInUp 0.8s ease-out;
            }

            .back-link {
              color: var(--color-text-muted);
              text-decoration: none;
              font-size: 14px;
              font-weight: 500;
              display: inline-flex;
              align-items: center;
              gap: 6px;
              margin-bottom: 32px;
              transition: all 0.3s ease;
            }

            .back-link:hover {
              color: var(--color-accent);
              transform: translateX(-4px);
            }

            h1 {
              font-family: var(--font-display);
              font-size: 42px;
              font-weight: 700;
              letter-spacing: -0.02em;
              margin-bottom: 48px;
              line-height: 1.1;
            }

            .flash-error {
              padding: 16px 20px;
              border-radius: 10px;
              margin-bottom: 32px;
              background: #fee2e2;
              color: #991b1b;
              border: 2px solid #ef4444;
              font-weight: 500;
            }

            .card {
              background: var(--color-surface);
              border-radius: 16px;
              padding: 40px;
              box-shadow:
                0 1px 2px rgba(0, 0, 0, 0.04),
                0 4px 8px rgba(0, 0, 0, 0.04),
                0 12px 24px rgba(0, 0, 0, 0.06);
            }

            .form-group {
              margin-bottom: 24px;
            }

            label {
              display: block;
              font-weight: 700;
              font-size: 14px;
              margin-bottom: 8px;
              color: var(--color-text);
            }

            .label-optional {
              color: var(--color-text-muted);
              font-weight: 400;
            }

            input, textarea, select {
              width: 100%;
              padding: 12px 16px;
              border: 2px solid var(--color-border);
              border-radius: 10px;
              font-size: 15px;
              font-family: var(--font-body);
              background: var(--color-surface);
              color: var(--color-text);
              transition: all 0.2s ease;
            }

            input:focus, textarea:focus, select:focus {
              outline: none;
              border-color: var(--color-accent);
              box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.1);
            }

            textarea {
              resize: vertical;
              min-height: 100px;
            }

            .help-text {
              font-size: 13px;
              color: var(--color-text-muted);
              margin-top: 6px;
            }

            .button-group {
              display: flex;
              gap: 12px;
              margin-top: 32px;
            }

            .btn {
              padding: 14px 24px;
              border-radius: 10px;
              font-size: 15px;
              font-weight: 600;
              text-decoration: none;
              transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
              border: none;
              cursor: pointer;
              flex: 1;
            }

            .btn-primary {
              background: var(--color-accent);
              color: white;
            }

            .btn-primary:hover {
              background: #059669;
              transform: translateY(-1px);
              box-shadow: 0 4px 12px rgba(16, 185, 129, 0.3);
            }

            .btn-secondary {
              background: var(--color-surface);
              color: var(--color-text);
              border: 2px solid var(--color-border);
            }

            .btn-secondary:hover {
              background: var(--color-hover);
              border-color: var(--color-text);
            }
          </style>
        </head>
        <body>
          <div class="container">
            <a href="/admin/event-types" class="back-link">← Back to Event Types</a>

            <h1>Edit Event Type</h1>

            ${error ? `<div class="flash-error">${escapeHtml(error)}</div>` : ''}

            <div class="card">
              <form method="POST" action="/admin/event-types/${escapeHtml(eventType.id)}">
                <div class="form-group">
                  <label for="name">Name *</label>
                  <input type="text" id="name" name="name" required value="${escapeHtml(eventType.name)}">
                </div>

                <div class="form-group">
                  <label for="slug">Slug *</label>
                  <input type="text" id="slug" name="slug" required value="${escapeHtml(eventType.slug)}" pattern="[a-z0-9-]+">
                  <div class="help-text">Lowercase letters, numbers, and hyphens only. Used in booking URLs.</div>
                </div>

                <div class="form-group">
                  <label for="duration_minutes">Duration (minutes) *</label>
                  <input type="number" id="duration_minutes" name="duration_minutes" required min="1" value="${escapeHtml(eventType.duration_minutes)}">
                </div>

                <hr style="border: none; border-top: 2px solid var(--color-border); margin: 32px 0;">
                <h2 style="font-family: var(--font-display); font-size: 24px; font-weight: 700; margin-bottom: 24px; color: var(--color-text);">Availability Limits</h2>

                <div class="form-group">
                  <label for="days_forward_limit">Days Forward Limit *</label>
                  <input type="number" id="days_forward_limit" name="days_forward_limit" min="1" max="90" value="${escapeHtml(eventType.days_forward_limit || 14)}">
                  <div class="help-text">How many days into the future to show availability.</div>
                </div>

                <div class="form-group">
                  <label for="max_days_per_week">Maximum Days Per Week <span class="label-optional">(optional)</span></label>
                  <input type="number" id="max_days_per_week" name="max_days_per_week" min="1" max="7" placeholder="All days (7)" value="${escapeHtml(eventType.max_days_per_week || '')}">
                  <div class="help-text">Limit to N days per week. Prioritizes days with existing bookings.</div>
                </div>

                <div class="form-group">
                  <label for="max_slots_per_day">Maximum Slots Per Day <span class="label-optional">(optional)</span></label>
                  <input type="number" id="max_slots_per_day" name="max_slots_per_day" min="1" max="20" placeholder="Unlimited" value="${escapeHtml(eventType.max_slots_per_day || '')}">
                  <div class="help-text">Limit visible time slots per day. Leave empty for unlimited.</div>
                </div>

                <hr style="border: none; border-top: 2px solid var(--color-border); margin: 32px 0;">

                <div class="form-group">
                  <label for="sender_domain">Sender domain <span class="label-optional">(optional)</span></label>
                  <input type="text" id="sender_domain" name="sender_domain" placeholder="example.com" value="${escapeHtml(eventType.sender_domain || '')}" pattern="[a-z0-9\-]+(\.[a-z0-9\-]+)+">
                  <div class="help-text">Confirmation emails come from this domain through Resend. Verify it in Resend first. Leave empty to use Google invites.</div>
                </div>

                <div class="form-group">
                  <label for="description">Description <span class="label-optional">(optional)</span></label>
                  <textarea id="description" name="description">${escapeHtml(eventType.description || '')}</textarea>
                </div>

                <div class="form-group">
                  <label for="is_active">Status</label>
                  <select id="is_active" name="is_active">
                    <option value="1" ${eventType.is_active ? 'selected' : ''}>Active</option>
                    <option value="0" ${!eventType.is_active ? 'selected' : ''}>Inactive</option>
                  </select>
                </div>

                <div class="button-group">
                  <a href="/admin/event-types" class="btn btn-secondary">Cancel</a>
                  <button type="submit" class="btn btn-primary">Update Event Type</button>
                </div>
              </form>
            </div>
          </div>
        </body>
      </html>
    `;
}
