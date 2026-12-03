/**
 * Admin event types list page template.
 */

import type { EventType } from '../db';
import { escapeHtml } from '../html';

export function eventTypesList(params: {
  eventTypes: EventType[];
  success: string | undefined;
  error: string | undefined;
}): string {
  const { eventTypes, success, error } = params;

  return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          <title>Event Types - Admin</title>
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

            @keyframes slideDown {
              from {
                opacity: 0;
                transform: translateY(-10px);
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

            header {
              display: flex;
              justify-content: space-between;
              align-items: center;
              margin-bottom: 48px;
              flex-wrap: wrap;
              gap: 20px;
            }

            h1 {
              font-family: var(--font-display);
              font-size: 42px;
              font-weight: 700;
              letter-spacing: -0.02em;
              line-height: 1.1;
            }

            .btn {
              display: inline-flex;
              align-items: center;
              gap: 8px;
              padding: 14px 24px;
              border-radius: 10px;
              font-size: 15px;
              font-weight: 600;
              text-decoration: none;
              transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
              border: none;
              cursor: pointer;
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

            .btn-danger {
              background: #ef4444;
              color: white;
              font-size: 14px;
              padding: 8px 16px;
            }

            .btn-danger:hover {
              background: #dc2626;
            }

            .flash-message {
              padding: 16px 20px;
              border-radius: 10px;
              margin-bottom: 32px;
              animation: slideDown 0.4s ease-out;
              font-weight: 500;
            }

            .flash-success {
              background: #d1fae5;
              color: #065f46;
              border: 2px solid #10b981;
            }

            .flash-error {
              background: #fee2e2;
              color: #991b1b;
              border: 2px solid #ef4444;
            }

            .card {
              background: var(--color-surface);
              border-radius: 16px;
              padding: 32px;
              box-shadow:
                0 1px 2px rgba(0, 0, 0, 0.04),
                0 4px 8px rgba(0, 0, 0, 0.04),
                0 12px 24px rgba(0, 0, 0, 0.06);
            }

            table {
              width: 100%;
              border-collapse: collapse;
            }

            thead {
              border-bottom: 2px solid var(--color-border);
            }

            th {
              text-align: left;
              padding: 12px 16px;
              font-weight: 700;
              font-size: 14px;
              text-transform: uppercase;
              letter-spacing: 0.05em;
              color: var(--color-text-muted);
            }

            td {
              padding: 16px;
              border-bottom: 1px solid var(--color-border);
            }

            tr:last-child td {
              border-bottom: none;
            }

            tbody tr {
              transition: background 0.2s ease;
            }

            tbody tr:hover {
              background: var(--color-hover);
            }

            .status-badge {
              display: inline-block;
              padding: 4px 12px;
              border-radius: 6px;
              font-size: 13px;
              font-weight: 600;
            }

            .status-active {
              background: #d1fae5;
              color: #065f46;
            }

            .status-inactive {
              background: #fee2e2;
              color: #991b1b;
            }

            .action-buttons {
              display: flex;
              gap: 8px;
            }

            .btn-small {
              padding: 8px 12px;
              font-size: 14px;
            }

            .empty-state {
              text-align: center;
              padding: 80px 24px;
              color: var(--color-text-muted);
            }

            .empty-state h3 {
              font-family: var(--font-display);
              font-size: 20px;
              font-weight: 700;
              margin-bottom: 12px;
              color: var(--color-text);
            }
          </style>
        </head>
        <body>
          <div class="container">
            <a href="/admin" class="back-link">← Back to Dashboard</a>

            <header>
              <h1>Event Types</h1>
              <a href="/admin/event-types/new" class="btn btn-primary">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                  <line x1="12" y1="5" x2="12" y2="19"></line>
                  <line x1="5" y1="12" x2="19" y2="12"></line>
                </svg>
                New Event Type
              </a>
            </header>

            ${success ? `<div class="flash-message flash-success">${escapeHtml(success)}</div>` : ''}
            ${error ? `<div class="flash-message flash-error">${escapeHtml(error)}</div>` : ''}

            <div class="card">
              ${eventTypes.length === 0 ? `
                <div class="empty-state">
                  <h3>No event types yet</h3>
                  <p>Create your first event type to get started</p>
                </div>
              ` : `
                <table>
                  <thead>
                    <tr>
                      <th>Name</th>
                      <th>Slug</th>
                      <th>Duration</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${eventTypes.map(et => `
                      <tr>
                        <td><strong>${escapeHtml(et.name)}</strong></td>
                        <td><code>${escapeHtml(et.slug)}</code></td>
                        <td>${escapeHtml(et.duration_minutes)} min</td>
                        <td>
                          <span class="status-badge ${et.is_active ? 'status-active' : 'status-inactive'}">
                            ${et.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </td>
                        <td>
                          <div class="action-buttons">
                            <a href="/admin/event-types/${escapeHtml(et.id)}/edit" class="btn btn-secondary btn-small">Edit</a>
                            <form method="POST" action="/admin/event-types/${escapeHtml(et.id)}/delete" style="display: inline;">
                              <button type="submit" class="btn btn-danger btn-small" onclick="return confirm('Delete this event type permanently? Its booking records are also removed.')">Delete</button>
                            </form>
                          </div>
                        </td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              `}
            </div>
          </div>
        </body>
      </html>
    `;
}
