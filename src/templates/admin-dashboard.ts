/**
 * Admin dashboard page template.
 */

import { escapeHtml } from '../html';

export function adminDashboard(
  userEmail: string,
  bookingUrl: string | null = null
): string {
  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Admin Dashboard</title>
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
            /* Refined Tech Luxury Palette */
            --color-primary: #18181b;
            --color-accent: #10b981;
            --color-background: #fafaf9;
            --color-surface: #ffffff;
            --color-text: #18181b;
            --color-text-muted: #71717a;
            --color-border: #e4e4e7;
            --color-hover: #f4f4f5;

            /* Typography */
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
            max-width: 1200px;
            margin: 0 auto;
            padding: 60px 24px;
            animation: fadeInUp 0.8s ease-out;
          }

          header {
            margin-bottom: 56px;
          }

          h1 {
            font-family: var(--font-display);
            font-size: 48px;
            font-weight: 700;
            letter-spacing: -0.02em;
            margin-bottom: 12px;
            line-height: 1.1;
          }

          .welcome {
            color: var(--color-text-muted);
            font-size: 18px;
            font-weight: 500;
          }

          .nav-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
            gap: 24px;
            margin-bottom: 48px;
          }

          .nav-card {
            background: var(--color-surface);
            border-radius: 16px;
            padding: 32px;
            text-decoration: none;
            color: var(--color-text);
            transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
            box-shadow:
              0 1px 2px rgba(0, 0, 0, 0.04),
              0 4px 8px rgba(0, 0, 0, 0.04);
            display: flex;
            gap: 20px;
            align-items: flex-start;
          }

          .nav-card:hover {
            transform: translateY(-4px);
            box-shadow:
              0 4px 6px rgba(0, 0, 0, 0.05),
              0 10px 20px rgba(0, 0, 0, 0.08);
            border: 2px solid var(--color-accent);
            padding: 30px;
          }

          .nav-icon {
            width: 48px;
            height: 48px;
            background: linear-gradient(135deg, var(--color-accent), #059669);
            border-radius: 10px;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
            box-shadow: 0 4px 6px rgba(16, 185, 129, 0.15);
          }

          .nav-content h2 {
            font-family: var(--font-display);
            font-size: 22px;
            font-weight: 700;
            margin-bottom: 8px;
            letter-spacing: -0.01em;
          }

          .nav-content p {
            font-size: 15px;
            color: var(--color-text-muted);
            line-height: 1.5;
          }

          .actions {
            display: flex;
            gap: 12px;
            flex-wrap: wrap;
          }

          .btn {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            padding: 12px 20px;
            border-radius: 10px;
            font-size: 15px;
            font-weight: 600;
            text-decoration: none;
            transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
            border: 2px solid var(--color-border);
            background: var(--color-surface);
            color: var(--color-text);
          }

          .btn:hover {
            background: var(--color-hover);
            border-color: var(--color-text);
            transform: translateY(-1px);
          }

          .btn-logout {
            border-color: #ef4444;
            color: #ef4444;
          }

          .btn-logout:hover {
            background: #fef2f2;
            border-color: #dc2626;
            color: #dc2626;
          }
        </style>
      </head>
      <body>
        <div class="container">
          <header>
            <h1>Admin Dashboard</h1>
            <p class="welcome">Welcome, ${escapeHtml(userEmail)}</p>
          </header>

          <div class="nav-grid">
            <a href="/admin/event-types" class="nav-card">
              <div class="nav-icon">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                  <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                  <line x1="16" y1="2" x2="16" y2="6"></line>
                  <line x1="8" y1="2" x2="8" y2="6"></line>
                  <line x1="3" y1="10" x2="21" y2="10"></line>
                </svg>
              </div>
              <div class="nav-content">
                <h2>Event Types</h2>
                <p>Manage your meeting types, durations, and descriptions</p>
              </div>
            </a>

            <a href="/admin/availability" class="nav-card">
              <div class="nav-icon">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                  <circle cx="12" cy="12" r="10"></circle>
                  <polyline points="12 6 12 12 16 14"></polyline>
                </svg>
              </div>
              <div class="nav-content">
                <h2>Availability</h2>
                <p>Set your weekly schedule and available time slots</p>
              </div>
            </a>

            ${bookingUrl ? `
            <a href="${escapeHtml(bookingUrl)}" class="nav-card">
              <div class="nav-icon">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                  <circle cx="12" cy="12" r="3"></circle>
                </svg>
              </div>
              <div class="nav-content">
                <h2>Preview Booking Page</h2>
                <p>See what your clients will see when booking with you</p>
              </div>
            </a>` : ''}
          </div>

          <div class="actions">
            <a href="/admin/logout" class="btn btn-logout">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path>
                <polyline points="16 17 21 12 16 7"></polyline>
                <line x1="21" y1="12" x2="9" y2="12"></line>
              </svg>
              Logout
            </a>
          </div>
        </div>
      </body>
    </html>
  `;
}
