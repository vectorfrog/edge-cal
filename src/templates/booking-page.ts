/**
 * Public booking page template (calendar, time slots, booking modal).
 *
 * The embedded client-side JS (calendar rendering, modal handling,
 * submitBooking, month-navigation setDate(1) fix) is moved verbatim
 * from the original route handler.
 */

import type { User, EventType } from '../db';
import { escapeHtml, EMBED_CSS, EMBED_SCRIPT } from '../html';
import { themeCss, themeQuery, type Theme } from '../theme';
import { calendarCells } from '../calendar-grid';

/**
 * Embed a string as a JS string literal inside the inline <script>.
 * JSON.stringify handles quoting/escaping; '<' is escaped to prevent
 * '</script>' breakout. escapeHtml would be wrong inside a script.
 */
function jsString(value: string): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

export function bookingPage(params: {
  user: User;
  eventType: EventType;
  username: string;
  event: string;
  slotsData: string;
  theme?: Partial<Theme>;
  /** Show Monday to Friday only. The host site sets it with weekends=0. */
  hideWeekends?: boolean;
}): string {
  const { user, eventType, username, event, slotsData } = params;
  const theme = params.theme ?? {};
  const hideWeekends = params.hideWeekends === true;
  // Both strings are built from validated hex only, never from raw input.
  // An empty theme gives empty strings, so the unthemed HTML stays the same.
  const overrides = themeCss(theme);
  const confirmSuffix = themeQuery(theme)
    ? ` + ${jsString(themeQuery(theme))}`
    : '';
  const ownerName = escapeHtml(user.full_name || username);

  return `
      <!DOCTYPE html>
      <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1">
          ${EMBED_SCRIPT}
          <title>Book ${escapeHtml(eventType.name)} - ${ownerName}</title>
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
              --color-accent-text: #ffffff;

              /* Derived from the variables above, so a theme only sets the base colors */
              --color-accent-strong: color-mix(in srgb, var(--color-accent) 81%, black);
              --color-accent-soft: color-mix(in srgb, var(--color-accent) 6%, var(--color-surface));
              --color-faint: color-mix(in srgb, var(--color-text) 18%, var(--color-surface));
              --color-disabled: color-mix(in srgb, var(--color-text) 39%, var(--color-surface));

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

            @keyframes glowPulse {
              0%, 100% { box-shadow: 0 0 20px color-mix(in srgb, var(--color-accent) 30%, transparent); }
              50% { box-shadow: 0 0 30px color-mix(in srgb, var(--color-accent) 50%, transparent); }
            }

            body {
              font-family: var(--font-body);
              background: var(--color-background);
              color: var(--color-text);
              line-height: 1.6;
              background-image:
                radial-gradient(at 80% 20%, color-mix(in srgb, var(--color-accent) 8%, transparent), transparent 50%),
                radial-gradient(at 20% 80%, color-mix(in srgb, var(--color-text) 5%, transparent), transparent 50%);
              min-height: 100vh;
            }
            .container {
              max-width: 1200px;
              margin: 0 auto;
              padding: 60px 24px;
              animation: fadeInUp 0.8s ease-out;
            }

            ${EMBED_CSS}

            .back-link {
              color: var(--color-text-muted);
              text-decoration: none;
              font-size: 14px;
              font-weight: 500;
              display: inline-flex;
              align-items: center;
              gap: 6px;
              margin-bottom: 48px;
              transition: all 0.3s ease;
            }
            .back-link:hover {
              color: var(--color-accent);
              transform: translateX(-4px);
            }

            header {
              margin-bottom: 56px;
              animation: fadeInUp 0.8s ease-out 0.1s backwards;
            }

            .event-info {
              display: flex;
              align-items: flex-start;
              gap: 20px;
            }

            .event-icon {
              width: 56px;
              height: 56px;
              background: linear-gradient(135deg, var(--color-accent), var(--color-accent-strong));
              border-radius: 12px;
              display: flex;
              align-items: center;
              justify-content: center;
              font-size: 28px;
              flex-shrink: 0;
              /* The SVG stroke is currentColor, so it follows the accent text */
              color: var(--color-accent-text);
              box-shadow:
                0 4px 6px color-mix(in srgb, var(--color-accent) 15%, transparent),
                0 10px 20px color-mix(in srgb, var(--color-accent) 10%, transparent);
            }

            .event-details h1 {
              font-family: var(--font-display);
              font-size: 36px;
              font-weight: 700;
              letter-spacing: -0.02em;
              margin-bottom: 8px;
              line-height: 1.2;
            }

            .event-meta {
              color: var(--color-text-muted);
              font-size: 15px;
              display: flex;
              gap: 24px;
              flex-wrap: wrap;
            }

            .meta-item {
              display: flex;
              align-items: center;
              gap: 8px;
              font-weight: 500;
            }
            .booking-interface {
              display: grid;
              grid-template-columns: repeat(12, 1fr);
              gap: 80px;
              animation: fadeInUp 0.8s ease-out 0.2s backwards;
            }

            @media (max-width: 1024px) {
              .booking-interface {
                grid-template-columns: 1fr;
                gap: 0;
                display: flex;
                flex-direction: column;
              }

              .calendar-section {
                order: 1;
                padding: 20px 20px 12px 20px !important;
                margin-bottom: 12px !important;
              }

              .slots-section {
                order: 2;
                min-height: auto !important;
              }

              .empty-state {
                padding: 32px 24px !important;
              }
            }

            /* Step flow */
            /* In the stacked layout the times sit below a tall calendar, and a
               guest can miss them. Show one step at a time there: the date
               picker, then the times with a way back. */
            .change-date {
              display: none;
              align-items: center;
              gap: 6px;
              min-height: 44px;
              margin-bottom: 16px;
              padding: 0;
              border: 0;
              background: none;
              color: var(--color-text-muted);
              font-family: var(--font-body);
              font-size: 14px;
              font-weight: 500;
              cursor: pointer;
              transition: color 0.3s ease;
            }

            .change-date:hover {
              color: var(--color-text);
            }

            .change-date:focus-visible {
              outline: 2px solid var(--color-accent);
              outline-offset: 4px;
              border-radius: 4px;
            }

            @media (max-width: 1024px) {
              .booking-interface:not(.step-times) .slots-section {
                display: none;
              }

              .booking-interface.step-times .calendar-section {
                display: none;
              }

              .booking-interface.step-times .change-date {
                display: inline-flex;
              }
            }
            /* End step flow */

            /* Calendar Section - Left side, columns 1-6 */
            .calendar-section {
              grid-column: 1 / 6;
              grid-row: 1;
              background: var(--color-surface);
              border-radius: 16px;
              padding: 32px;
              box-shadow:
                0 1px 2px rgba(0, 0, 0, 0.04),
                0 4px 8px rgba(0, 0, 0, 0.04),
                0 12px 24px rgba(0, 0, 0, 0.06);
            }

            .calendar-header {
              display: flex;
              justify-content: space-between;
              align-items: center;
              margin-bottom: 28px;
            }

            .month-nav {
              display: flex;
              gap: 8px;
            }

            .nav-btn {
              background: var(--color-surface);
              border: 1.5px solid var(--color-border);
              border-radius: 8px;
              width: 40px;
              height: 40px;
              cursor: pointer;
              font-size: 18px;
              color: var(--color-text-muted);
              padding: 0;
              transition: all 0.2s ease;
              display: flex;
              align-items: center;
              justify-content: center;
            }

            .nav-btn:hover {
              background: var(--color-hover);
              border-color: var(--color-accent);
              color: var(--color-accent);
              transform: scale(1.05);
            }

            .month-label {
              font-family: var(--font-display);
              font-size: 20px;
              font-weight: 700;
              flex: 1;
              text-align: center;
              letter-spacing: -0.01em;
            }

            .calendar-grid {
              display: grid;
              grid-template-columns: repeat(7, 1fr);
              gap: 6px;
            }

            .calendar-grid.no-weekends {
              grid-template-columns: repeat(5, 1fr);
            }

            .weekday {
              text-align: center;
              font-size: 11px;
              font-weight: 700;
              color: var(--color-text-muted);
              text-transform: uppercase;
              letter-spacing: 0.05em;
              padding: 12px 0;
            }

            .day {
              aspect-ratio: 1;
              display: flex;
              align-items: center;
              justify-content: center;
              border-radius: 10px;
              font-size: 15px;
              font-weight: 500;
              cursor: pointer;
              border: 2px solid transparent;
              background: var(--color-background);
              transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
              position: relative;
            }

            .day.empty {
              background: transparent;
              cursor: default;
            }

            .day.unavailable {
              color: var(--color-faint);
              cursor: not-allowed;
              background: transparent;
            }

            .day.available:hover {
              border-color: var(--color-accent);
              background: var(--color-accent-soft);
              transform: translateY(-2px) scale(1.05);
              box-shadow: 0 4px 12px color-mix(in srgb, var(--color-accent) 15%, transparent);
            }

            .day.selected {
              background: var(--color-accent);
              color: var(--color-accent-text);
              font-weight: 700;
              border-color: var(--color-accent);
              box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-accent) 20%, transparent);
              animation: glowPulse 2s infinite;
            }

            .timezone {
              margin-top: 28px;
              padding-top: 24px;
              border-top: 1.5px solid var(--color-border);
              font-size: 14px;
              color: var(--color-text-muted);
              font-weight: 500;
              text-align: center;
            }

            /* Time Slots Section - Right side, columns 6-13 */
            .slots-section {
              grid-column: 6 / 13;
              grid-row: 1;
              min-height: 500px;
            }


            .slots-header {
              margin-bottom: 28px;
            }

            .selected-date {
              font-family: var(--font-display);
              font-size: 24px;
              font-weight: 700;
              margin-bottom: 8px;
              letter-spacing: -0.01em;
            }

            .slot-count {
              font-size: 15px;
              color: var(--color-text-muted);
              font-weight: 500;
            }

            .time-slots {
              display: grid;
              grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
              gap: 12px;
              margin-bottom: 40px;
            }

            .time-slot {
              background: var(--color-surface);
              border: 2px solid var(--color-border);
              border-radius: 10px;
              padding: 14px 16px;
              text-align: center;
              cursor: pointer;
              font-size: 15px;
              font-weight: 600;
              color: var(--color-text);
              transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
              box-shadow: 0 1px 3px rgba(0, 0, 0, 0.04);
            }

            .time-slot:hover {
              border-color: var(--color-accent);
              background: var(--color-accent-soft);
              transform: translateY(-2px);
              box-shadow: 0 4px 12px color-mix(in srgb, var(--color-accent) 12%, transparent);
            }

            .time-slot.selected {
              background: var(--color-accent);
              border-color: var(--color-accent);
              color: var(--color-accent-text);
              box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-accent) 20%, transparent);
            }

            .empty-state {
              text-align: center;
              padding: 120px 24px;
              color: var(--color-text-muted);
            }

            .empty-state-icon {
              font-size: 64px;
              margin-bottom: 20px;
              opacity: 0.2;
            }

            .empty-state h3 {
              font-family: var(--font-display);
              font-size: 20px;
              font-weight: 700;
              margin-bottom: 8px;
              color: var(--color-text);
            }

            .empty-state p {
              font-size: 15px;
            }

            /* Modal Backdrop */
            .modal-backdrop {
              position: fixed;
              top: 0;
              left: 0;
              right: 0;
              bottom: 0;
              background: rgba(0, 0, 0, 0.6);
              backdrop-filter: blur(4px);
              z-index: 1000;
              display: none;
              animation: fadeIn 0.25s ease-out;
            }

            .modal-backdrop.active {
              display: flex;
              align-items: center;
              justify-content: center;
              padding: 20px;
            }

            @keyframes fadeIn {
              from { opacity: 0; }
              to { opacity: 1; }
            }

            @keyframes slideUp {
              from {
                opacity: 0;
                transform: translateY(40px);
              }
              to {
                opacity: 1;
                transform: translateY(0);
              }
            }

            /* Modal Container */
            .booking-modal {
              background: var(--color-surface);
              border-radius: 20px;
              max-width: 560px;
              width: 100%;
              max-height: 90vh;
              overflow-y: auto;
              box-shadow:
                0 4px 6px rgba(0, 0, 0, 0.05),
                0 10px 20px rgba(0, 0, 0, 0.1),
                0 20px 40px rgba(0, 0, 0, 0.15);
              animation: slideUp 0.3s ease-out;
              position: relative;
            }

            @media (max-width: 640px) {
              .booking-modal {
                max-width: 100%;
                max-height: 95vh;
                border-radius: 20px 20px 0 0;
                margin-top: auto;
              }

              .modal-backdrop.active {
                align-items: flex-end;
                padding: 0;
              }
            }

            /* Modal Header */
            .modal-header {
              padding: 32px 32px 24px;
              border-bottom: 2px solid var(--color-border);
              position: relative;
            }

            .modal-close {
              position: absolute;
              top: 24px;
              right: 24px;
              width: 36px;
              height: 36px;
              border: none;
              background: var(--color-hover);
              border-radius: 8px;
              cursor: pointer;
              display: flex;
              align-items: center;
              justify-content: center;
              color: var(--color-text-muted);
              transition: all 0.2s ease;
            }

            .modal-close:hover {
              background: var(--color-border);
              color: var(--color-text);
            }

            .modal-title {
              font-family: var(--font-display);
              font-size: 24px;
              font-weight: 700;
              color: var(--color-text);
              letter-spacing: -0.02em;
              margin-bottom: 8px;
            }

            .modal-subtitle {
              font-size: 15px;
              color: var(--color-text-muted);
              font-weight: 500;
            }

            /* Embedded details step */
            /* In an iframe the fixed modal centres in the frame, not on the
               guest's screen. The host often gives the frame a tall fixed
               height, so the modal lands out of view and its focus jumps the
               host page. Inside a frame the form is a third step in normal
               flow instead: it takes the place of the calendar and times.
               These selectors are more specific than the modal and bottom
               sheet rules above, so they win at all widths. */
            .is-embedded .modal-backdrop.active {
              position: static;
              display: block;
              padding: 0;
              background: none;
              backdrop-filter: none;
              z-index: auto;
              animation: fadeIn 0.25s ease-out;
            }

            .is-embedded .booking-modal {
              max-width: 640px;
              max-height: none;
              overflow: visible;
              margin: 0;
              border-radius: 16px;
              box-shadow:
                0 1px 2px rgba(0, 0, 0, 0.04),
                0 4px 8px rgba(0, 0, 0, 0.04),
                0 12px 24px rgba(0, 0, 0, 0.06);
              /* Fade only. A slide would move the form after the scroll. */
              animation: fadeIn 0.25s ease-out;
            }

            .is-embedded.step-details #booking-interface {
              display: none;
            }

            .is-embedded .modal-close {
              display: none;
            }

            .is-embedded .change-time {
              display: inline-flex;
            }
            /* End embedded details step */

            /* Modal Body */
            .modal-body {
              padding: 32px;
            }

            .form-header {
              margin-bottom: 28px;
              padding-bottom: 20px;
              border-bottom: 2px solid var(--color-border);
            }

            .selected-time-display {
              font-family: var(--font-display);
              font-size: 18px;
              font-weight: 700;
              color: var(--color-text);
              letter-spacing: -0.01em;
            }

            .form-group {
              margin-bottom: 20px;
            }

            label {
              display: block;
              font-weight: 700;
              font-size: 14px;
              margin-bottom: 8px;
              color: var(--color-text);
              letter-spacing: -0.01em;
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
              box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-accent) 10%, transparent);
              background: var(--color-surface);
            }

            input::placeholder, textarea::placeholder {
              color: var(--color-disabled);
            }

            textarea {
              resize: vertical;
              min-height: 100px;
              line-height: 1.6;
            }

            /* Modal Footer */
            .modal-footer {
              padding: 24px 32px 32px;
              border-top: 2px solid var(--color-border);
              display: flex;
              gap: 12px;
            }

            .btn {
              padding: 14px 24px;
              border-radius: 10px;
              font-size: 15px;
              font-weight: 700;
              cursor: pointer;
              transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
              font-family: var(--font-body);
              border: none;
              flex: 1;
            }

            .btn-primary {
              background: var(--color-accent);
              color: var(--color-accent-text);
            }

            .btn-primary:hover {
              background: var(--color-accent-strong);
              transform: translateY(-1px);
              box-shadow: 0 4px 12px color-mix(in srgb, var(--color-accent) 30%, transparent);
            }

            .btn-primary:active {
              transform: translateY(0);
            }

            .btn-primary:disabled {
              background: var(--color-disabled);
              cursor: not-allowed;
              transform: none;
              box-shadow: none;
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
${overrides}
          </style>
        </head>
        <body>
          <div class="container">
            <a href="/" class="back-link">← Back</a>

            <header>
              <div class="event-info">
                <div class="event-icon">
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                    <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                    <line x1="16" y1="2" x2="16" y2="6"></line>
                    <line x1="8" y1="2" x2="8" y2="6"></line>
                    <line x1="3" y1="10" x2="21" y2="10"></line>
                  </svg>
                </div>
                <div class="event-details">
                  <h1>${escapeHtml(eventType.name)}</h1>
                  <div class="event-meta">
                    <span class="meta-item">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <circle cx="12" cy="12" r="10"></circle>
                        <polyline points="12 6 12 12 16 14"></polyline>
                      </svg>
                      ${escapeHtml(eventType.duration_minutes)} minutes
                    </span>
                    <span class="meta-item">
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path>
                        <circle cx="12" cy="7" r="4"></circle>
                      </svg>
                      ${ownerName}
                    </span>
                  </div>
                </div>
              </div>
            </header>

            <div class="booking-interface" id="booking-interface">
              <!-- Time Slots Section (Left) -->
              <div class="slots-section">
                <button type="button" class="change-date" id="change-date" onclick="showDatePicker()">← Change date</button>
                <div id="slots-container">
                  <div class="empty-state">
                    <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="opacity: 0.2; margin: 0 auto 20px;">
                      <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                      <line x1="16" y1="2" x2="16" y2="6"></line>
                      <line x1="8" y1="2" x2="8" y2="6"></line>
                      <line x1="3" y1="10" x2="21" y2="10"></line>
                    </svg>
                    <h3>Select a date</h3>
                    <p>Choose an available date from the calendar to see time slots</p>
                  </div>
                </div>
              </div>

              <!-- Calendar Section (Right) -->
              <div class="calendar-section">
                <div class="calendar-header">
                  <div class="month-nav">
                    <button class="nav-btn" onclick="previousMonth()">‹</button>
                  </div>
                  <div class="month-label" id="month-label"></div>
                  <div class="month-nav">
                    <button class="nav-btn" onclick="nextMonth()">›</button>
                  </div>
                </div>

                <div class="calendar-grid${hideWeekends ? ' no-weekends' : ''}" id="calendar-grid">
                  <div class="weekday">M</div>
                  <div class="weekday">T</div>
                  <div class="weekday">W</div>
                  <div class="weekday">T</div>
                  <div class="weekday">F</div>${hideWeekends ? '' : `
                  <div class="weekday">S</div>
                  <div class="weekday">S</div>`}
                </div>

                <div class="timezone">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="display: inline-block; vertical-align: middle; margin-right: 6px;">
                    <circle cx="12" cy="12" r="10"></circle>
                    <line x1="2" y1="12" x2="22" y2="12"></line>
                    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path>
                  </svg>
                  ${escapeHtml(user.timezone)}
                </div>
              </div>
            </div>

          <!-- Booking Modal. It sits in the container, so in an iframe the
               form takes the place of the booking interface, below the header.
               Standalone, it is a fixed overlay and its place has no effect. -->
          <div class="modal-backdrop" id="modal-backdrop" onclick="closeModalOnBackdrop(event)">
            <div class="booking-modal" onclick="event.stopPropagation()">
              <div class="modal-header">
                <button type="button" class="change-date change-time" id="change-time" onclick="closeModal()">← Change time</button>
                <button class="modal-close" onclick="closeModal()" aria-label="Close">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                    <line x1="18" y1="6" x2="6" y2="18"></line>
                    <line x1="6" y1="6" x2="18" y2="18"></line>
                  </svg>
                </button>
                <h2 class="modal-title">Enter your details</h2>
                <p class="modal-subtitle" id="modal-subtitle">You're booking 30-Minute Meeting</p>
              </div>

              <form id="booking-form" onsubmit="submitBooking(event)">
                <div class="modal-body">
                  <div class="form-group">
                    <label for="name">Name *</label>
                    <input type="text" id="name" name="name" required placeholder="John Doe" autocomplete="name">
                  </div>

                  <div class="form-group">
                    <label for="email">Email *</label>
                    <input type="email" id="email" name="email" required placeholder="john@example.com" autocomplete="email">
                  </div>

                  <div class="form-group">
                    <label for="notes">Additional notes (optional)</label>
                    <textarea id="notes" name="notes" placeholder="Please share anything that will help prepare for our meeting"></textarea>
                  </div>
                </div>

                <div class="modal-footer">
                  <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
                  <button type="submit" class="btn btn-primary" id="submit-btn">Schedule Event</button>
                </div>
              </form>
            </div>
          </div>
          </div>

          <script>
            // Available slots data from server.
            // slotsData is JSON.stringify(...).replace(/</g, '\\u003c') from the
            // route — script-safe JSON, so no escapeHtml here (it would corrupt it).
            const allSlots = ${slotsData};

            // Organize slots by date
            const slotsByDate = {};
            allSlots.forEach(slot => {
              if (!slotsByDate[slot.date]) {
                slotsByDate[slot.date] = [];
              }
              slotsByDate[slot.date].push(slot);
            });

            let currentMonth = new Date();
            let selectedDate = null;
            let selectedSlot = null;

            // The host site hides Saturday and Sunday with weekends=0.
            const HIDE_WEEKENDS = ${hideWeekends ? 'true' : 'false'};
            // Source of the tested layout function, so the page and the
            // tests run the same code.
            const calendarCells = ${calendarCells.toString()};
            // EMBED_SCRIPT in the head sets the class before this runs.
            const IS_EMBEDDED = document.documentElement.classList.contains('is-embedded');

            // Initialize calendar
            renderCalendar();

            function renderCalendar() {
              const year = currentMonth.getFullYear();
              const month = currentMonth.getMonth();

              // Update month label
              document.getElementById('month-label').textContent =
                currentMonth.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });

              const calendarGrid = document.getElementById('calendar-grid');

              // Remove all day elements (keep weekday headers)
              const existingDays = calendarGrid.querySelectorAll('.day');
              existingDays.forEach(day => day.remove());

              const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
              const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

              // calendarCells gives the cells in display order, with filler
              // days of the other months and without weekends when hidden.
              calendarCells(year, month, HIDE_WEEKENDS).forEach((cell) => {
                const dayEl = document.createElement('div');
                dayEl.className = 'day';
                dayEl.textContent = cell.day;

                if (!cell.inMonth) {
                  dayEl.classList.add('unavailable');
                  calendarGrid.appendChild(dayEl);
                  return;
                }

                const date = new Date(year, month, cell.day);
                // Format to match availability data: "Monday, January 30"
                const dateStr = \`\${days[date.getDay()]}, \${months[date.getMonth()]} \${date.getDate()}\`;

                // A day is bookable iff the server shipped slots for it. Slot
                // dates are OWNER-timezone: comparing against the visitor's
                // local clock would wrongly disable the owner's current day
                // for visitors in timezones ahead of the owner.
                const hasSlots = slotsByDate[dateStr] && slotsByDate[dateStr].length > 0;

                if (!hasSlots) {
                  dayEl.classList.add('unavailable');
                } else {
                  dayEl.classList.add('available');
                  dayEl.onclick = () => selectDate(dateStr, date);
                }

                if (selectedDate === dateStr) {
                  dayEl.classList.add('selected');
                }

                calendarGrid.appendChild(dayEl);
              });
            }

            function selectDate(dateStr, date) {
              selectedDate = dateStr;
              selectedSlot = null;

              renderCalendar();
              renderTimeSlots(dateStr);

              // Close modal if open
              closeModal();

              // Stacked layout: replace the calendar with the times, so the
              // guest does not need to scroll to find them. The class has no
              // effect in the two-column layout.
              document.getElementById('booking-interface').classList.add('step-times');
            }

            function showDatePicker() {
              // Keep the selected date, so the calendar still marks it.
              document.getElementById('booking-interface').classList.remove('step-times');
            }

            function renderTimeSlots(dateStr) {
              const slots = slotsByDate[dateStr] || [];
              const container = document.getElementById('slots-container');

              if (slots.length === 0) {
                container.innerHTML = \`
                  <div class="empty-state">
                    <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="opacity: 0.2; margin: 0 auto 20px;">
                      <circle cx="12" cy="12" r="10"></circle>
                      <line x1="15" y1="9" x2="9" y2="15"></line>
                      <line x1="9" y1="9" x2="15" y2="15"></line>
                    </svg>
                    <h3>No availability</h3>
                    <p>There are no available time slots for this date</p>
                  </div>
                \`;
                return;
              }

              container.innerHTML = \`
                <div class="slots-header">
                  <div class="selected-date">\${dateStr}</div>
                  <div class="slot-count">\${slots.length} available time\${slots.length === 1 ? '' : 's'}</div>
                </div>
                <div class="time-slots" id="time-slots"></div>
              \`;

              const slotsContainer = document.getElementById('time-slots');
              slots.forEach(slot => {
                const slotEl = document.createElement('button');
                slotEl.type = 'button';
                slotEl.className = 'time-slot';
                slotEl.textContent = slot.startTime;
                slotEl.onclick = () => selectTimeSlot(slot);
                slotsContainer.appendChild(slotEl);
              });
            }

            function selectTimeSlot(slot) {
              selectedSlot = slot;

              // Update UI
              document.querySelectorAll('.time-slot').forEach(el => el.classList.remove('selected'));
              event.target.classList.add('selected');

              // Show booking modal
              openModal(slot);
            }

            function openModal(slot) {
              const modal = document.getElementById('modal-backdrop');
              const subtitle = document.getElementById('modal-subtitle');

              subtitle.textContent = \`\${slot.date} at \${slot.startTime}\`;
              modal.classList.add('active');

              if (IS_EMBEDDED) {
                // The form replaces the booking interface in the flow.
                document.documentElement.classList.add('step-details');
                // A plain focus() scrolls the host page to the field. Bring
                // the submit button into view first, then the top of the
                // form. If the form is taller than the guest's screen, the
                // top wins. The scrolls are instant, so a host page with
                // smooth scroll does not drop the second one.
                ['.modal-footer', '.modal-header'].forEach((selector) => {
                  const part = modal.querySelector(selector);
                  try {
                    part.scrollIntoView({ block: 'nearest', behavior: 'instant' });
                  } catch (e) {
                    // An old browser can reject 'instant'. The form must still open.
                    part.scrollIntoView(false);
                  }
                });
                document.getElementById('name').focus({ preventScroll: true });
                // The host page scrolls, not this frame, so the body scroll stays on.
                return;
              }

              // Focus first input
              setTimeout(() => {
                document.getElementById('name').focus();
              }, 100);

              // Prevent body scroll
              document.body.style.overflow = 'hidden';
            }

            function closeModal() {
              const modal = document.getElementById('modal-backdrop');
              const wasActive = modal.classList.contains('active');
              modal.classList.remove('active');

              if (IS_EMBEDDED) {
                // Return to the times step. Keep the typed values, because
                // the guest often goes back only to pick another time.
                document.documentElement.classList.remove('step-details');
                const slotEl = document.querySelector('.time-slot.selected');
                if (wasActive && slotEl) {
                  // The focused field is now hidden. Move the focus to the
                  // chosen time without a scroll of the host page.
                  slotEl.focus({ preventScroll: true });
                }
                return;
              }

              // Reset form
              document.getElementById('booking-form').reset();

              // Restore body scroll
              document.body.style.overflow = '';
            }

            function closeModalOnBackdrop(event) {
              // Embedded, the backdrop is a plain block around the form, and
              // a click beside the form must not close it.
              if (IS_EMBEDDED) return;
              if (event.target === event.currentTarget) {
                closeModal();
              }
            }

            function cancelBooking() {
              selectedSlot = null;
              document.querySelectorAll('.time-slot').forEach(el => el.classList.remove('selected'));
              closeModal();
            }

            // ESC key to close modal
            document.addEventListener('keydown', (e) => {
              if (e.key === 'Escape') {
                const modal = document.getElementById('modal-backdrop');
                if (modal.classList.contains('active')) {
                  closeModal();
                }
              }
            });

            // Tell the page that embeds this iframe that a booking succeeded.
            // Each site records the conversion in its own analytics, so Edge-Cal
            // holds no per-site keys. The message has no name, email or notes,
            // so any origin can receive it.
            function notifyParent(slot) {
              if (window.parent === window) return;
              try {
                window.parent.postMessage({
                  type: 'edge-cal:booked',
                  version: 1,
                  username: ${jsString(username)},
                  event: ${jsString(event)},
                  start: slot.start,
                  end: slot.end,
                  durationMinutes: ${Number(eventType.duration_minutes)},
                }, '*');
              } catch (e) {
                // A failed message must not stop the redirect to the confirmation page.
              }
            }

            async function submitBooking(event) {
              event.preventDefault();

              if (!selectedSlot) {
                alert('Please select a time slot');
                return;
              }

              const submitBtn = document.getElementById('submit-btn');
              submitBtn.disabled = true;
              submitBtn.textContent = 'Scheduling...';

              const formData = {
                username: ${jsString(username)},
                event: ${jsString(event)},
                start: selectedSlot.start,
                end: selectedSlot.end,
                name: document.getElementById('name').value,
                email: document.getElementById('email').value,
                notes: document.getElementById('notes').value,
                // Lets the confirmation email show the guest's local time.
                timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
              };

              try {
                const response = await fetch('/api/book', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(formData),
                });

                const result = await response.json();

                if (result.success) {
                  notifyParent(selectedSlot);
                  window.location.href = '/booking/confirmed?id=' + result.bookingId${confirmSuffix};
                } else {
                  alert('Booking failed: ' + result.error);
                  submitBtn.disabled = false;
                  submitBtn.textContent = 'Schedule Event';
                }
              } catch (error) {
                alert('Network error: ' + error.message);
                submitBtn.disabled = false;
                submitBtn.textContent = 'Schedule Event';
              }
            }

            function previousMonth() {
              currentMonth.setDate(1); // Set to 1st to avoid month overflow
              currentMonth.setMonth(currentMonth.getMonth() - 1);
              renderCalendar();
            }

            function nextMonth() {
              currentMonth.setDate(1); // Set to 1st to avoid month overflow
              currentMonth.setMonth(currentMonth.getMonth() + 1);
              renderCalendar();
            }
          </script>
        </body>
      </html>
    `;
}
