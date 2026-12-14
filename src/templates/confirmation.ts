/**
 * Booking confirmation page template.
 *
 * Pass a validated booking id (the route enforces UUID format) or null to
 * render an "Unknown booking" page instead.
 */

import { escapeHtml, EMBED_CSS, EMBED_SCRIPT } from '../html';
import { themeCss, type Theme } from '../theme';

/**
 * Extra CSS for a themed page. Variable names match the booking page, so
 * themeCss sets them. Every value comes from validated hex.
 */
function themedRules(theme: Partial<Theme>): string {
  const base = themeCss(theme);
  if (!base) return '';
  // Test the validated output, so a bad value never changes the rules.
  const has = (name: string) => base.includes(`${name}:`);
  const extra: string[] = [];
  // The default heading color is a fixed green, so derive one from the accent.
  if (has('--color-accent')) {
    extra.push('--color-accent-strong: color-mix(in srgb, var(--color-accent) 81%, black);');
  } else if (has('--color-text')) {
    extra.push('--color-accent-strong: var(--color-text);');
  }
  // Fixed grays could vanish on a custom background, so follow the theme.
  if (has('--color-text')) {
    extra.push('--color-link: var(--color-text);', '--color-box-text: var(--color-text);');
    if (!has('--color-text-muted')) {
      extra.push('--color-text-muted: color-mix(in srgb, var(--color-text) 65%, var(--color-background));');
    }
  }
  if (has('--color-surface')) extra.push('--color-box-bg: var(--color-surface);');
  const vars = extra.length ? `\n:root {\n  ${extra.join('\n  ')}\n}` : '';
  return `${base}${vars}\nbody { background: var(--color-background); color: var(--color-text); }`;
}

export function confirmationPage(
  bookingId: string | null,
  theme: Partial<Theme> = {}
): string {
  const known = bookingId !== null;

  return `
    <!DOCTYPE html>
    <html>
      <head>
        ${EMBED_SCRIPT}
        <title>${known ? 'Booking Confirmed' : 'Unknown Booking'}</title>
        <style>
          ${EMBED_CSS}
          :root {
            /* Page defaults match the browser defaults, so a theme can mix against them */
            --color-background: #ffffff;
            --color-text: #000000;
            --color-accent-strong: #059669;
            --color-text-muted: #6b7280;
            --color-link: #3b82f6;
            --color-box-bg: #f3f4f6;
            --color-box-text: #374151;
          }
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
            color: ${known ? 'var(--color-accent-strong)' : 'var(--color-text-muted)'};
          }
          p {
            color: var(--color-text-muted);
            font-size: 16px;
            line-height: 1.6;
            margin-bottom: 12px;
          }
          .booking-id {
            background: var(--color-box-bg);
            padding: 8px 12px;
            border-radius: 6px;
            font-family: monospace;
            font-size: 14px;
            color: var(--color-box-text);
            display: inline-block;
            margin-top: 20px;
          }
          a {
            display: inline-block;
            margin-top: 32px;
            color: var(--color-link);
            text-decoration: none;
            font-weight: 600;
          }
${themedRules(theme)}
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
        <a href="/" class="back-link">← Back to home</a>
      </body>
    </html>
  `;
}
