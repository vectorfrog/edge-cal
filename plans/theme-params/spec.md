# Theme Parameters Spec

> Status: Approved
> Created: 2026-12-14

## Goals

A site that embeds the booking page passes its colors in the URL, and the booking page uses them. The widget then looks like part of the host site.

The confirmation page shown after a booking keeps the same colors.

A URL with no theme parameters renders the same page as today.

## Boundaries

- Colors only. No fonts, radius, logo, custom CSS or URLs.
- No theme stored in the database. The URL is the only source.
- No change to the booking flow, the `edge-cal:booked` message or the admin pages.
- The "← Back" link stays as it is.

## Interface

Query parameters on `GET /book/:username/:event` and `GET /booking/confirmed`:

| Parameter | Sets | Default |
|-----------|------|---------|
| `accent` | Buttons, selected day and slot, icon tile, focus rings, glow | `10b981` |
| `accent_text` | Text on the accent color | black or white, whichever has more contrast with `accent` |
| `bg` | Page background | `fafaf9` |
| `surface` | Cards, calendar, modal | `ffffff` |
| `text` | Headings and body text | `18181b` |
| `muted` | Secondary text | `71717a` |

A value is 6 hex digits with no `#`, because `#` starts the URL fragment. The match is `^[0-9a-fA-F]{6}$`.

Border, hover, placeholder and disabled colors are mixed from `text` and `surface`. Accent tints, shadows and the hover shade are mixed from `accent`.

### Example Usage

```html
<iframe src="https://edge-cal.example.workers.dev/book/kevin/intro-call?accent=ff6b6b&amp;accent_text=0b1f33&amp;bg=f6f3ec&amp;surface=ffffff&amp;text=0b1f33&amp;muted=5a6573"></iframe>
```

### Module

`src/theme.ts`:

```ts
export interface Theme { accent: string; accentText: string; bg: string; surface: string; text: string; muted: string }

// Reads and validates the query. Unknown keys and bad values are dropped.
export function parseTheme(query: Record<string, string | undefined>): Partial<Theme>

// CSS declarations for :root. Values come only from validated hex.
export function themeCss(theme: Partial<Theme>): string

// Query string with the validated values, or '' when there are none.
export function themeQuery(theme: Partial<Theme>): string
```

## Expected Behavior

### Happy Path

1. The host page loads the booking URL with theme parameters.
2. The route calls `parseTheme` and passes the result to the template.
3. The template writes the overrides into `:root`. Every color on the page comes from those variables.
4. After a booking, the page redirects to `/booking/confirmed?id=...` plus `themeQuery`. The server builds that query from validated values. The client script does not read `location.search`.
5. The confirmation page shows the same colors.

### Edge Cases

- No parameters: the HTML has the default values, and the page looks the same as before this change.
- Some parameters: each missing one keeps its default.
- `accent` with no `accent_text`: text on the accent is `000000` or `ffffff` by WCAG contrast. `ff6b6b` gets black.
- Upper-case hex is accepted.
- A repeated parameter uses its first value.

### Error Cases

- A bad value is ignored and the default applies. Examples: `red`, `#ff0000`, `fff`, `ff6b6b;}body{display:none`, `</style><script>alert(1)</script>`.
- No bad value appears anywhere in the response body.
- The page never returns an error because of a theme parameter.
