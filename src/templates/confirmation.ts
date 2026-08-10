/**
 * Booking confirmation page template.
 *
 * Pass a validated booking id (the route enforces UUID format) or null to
 * render an "Unknown booking" page instead.
 */

import { escapeHtml } from '../html';

export function confirmationPage(bookingId: string | null): string {
  const known = bookingId !== null;

  return `
    <!DOCTYPE html>
    <html>
      <head>
        <title>${known ? 'Booking Confirmed' : 'Unknown Booking'}</title>
        <style>
          body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif;
            max-width: 600px;
            margin: 60px auto;
            padding: 0 20px;
            text-align: center;
          }
          .success-icon {
            font-size: 64px;
            margin-bottom: 24px;
          }
          h1 {
            font-size: 32px;
            margin-bottom: 16px;
            color: ${known ? '#059669' : '#6b7280'};
          }
          p {
            color: #6b7280;
            font-size: 16px;
            line-height: 1.6;
            margin-bottom: 12px;
          }
          .booking-id {
            background: #f3f4f6;
            padding: 8px 12px;
            border-radius: 6px;
            font-family: monospace;
            font-size: 14px;
            color: #374151;
            display: inline-block;
            margin-top: 20px;
          }
          a {
            display: inline-block;
            margin-top: 32px;
            color: #3b82f6;
            text-decoration: none;
            font-weight: 600;
          }
        </style>
      </head>
      <body>
        ${known
          ? `
        <div class="success-icon">✅</div>
        <h1>You're all set!</h1>
        <p>Your meeting has been confirmed.</p>
        <p>You'll receive a Google Calendar invitation at the email address you provided.</p>
        <p class="booking-id">Booking ID: ${escapeHtml(bookingId)}</p>`
          : `
        <div class="success-icon">❓</div>
        <h1>Unknown booking</h1>
        <p>We couldn't find that booking. Check the link in your calendar invitation.</p>`}
        <a href="/">← Back to home</a>
      </body>
    </html>
  `;
}
