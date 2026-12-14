/**
 * Theme parameters for the booking and confirmation pages.
 *
 * Values go into a <style> block on a page that collects personal data.
 * escapeHtml does not make CSS safe. The only defense is strict validation:
 * a value is exactly 6 hex digits or it is dropped. The output functions
 * build CSS and query text from validated values only.
 */

export interface Theme {
  accent: string;
  accentText: string;
  bg: string;
  surface: string;
  text: string;
  muted: string;
}

// Query key for each theme field. Any other key is ignored.
const QUERY_KEYS: ReadonlyArray<readonly [keyof Theme, string]> = [
  ['accent', 'accent'],
  ['accentText', 'accent_text'],
  ['bg', 'bg'],
  ['surface', 'surface'],
  ['text', 'text'],
  ['muted', 'muted'],
];

const HEX_6 = /^[0-9a-fA-F]{6}$/;

/** Read and validate the query. Unknown keys and bad values are dropped. */
export function parseTheme(
  query: Record<string, string | undefined>
): Partial<Theme> {
  const theme: Partial<Theme> = {};
  for (const [field, key] of QUERY_KEYS) {
    const value = query[key];
    // Lower-case so output never depends on the caller's casing.
    if (typeof value === 'string' && HEX_6.test(value)) {
      theme[field] = value.toLowerCase();
    }
  }
  return theme;
}

function channel(hex: string, start: number): number {
  const c = parseInt(hex.slice(start, start + 2), 16) / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** WCAG relative luminance of a 6-digit hex color. */
export function luminance(hex: string): number {
  return 0.2126 * channel(hex, 0) + 0.7152 * channel(hex, 2) + 0.0722 * channel(hex, 4);
}

/** WCAG contrast ratio of two 6-digit hex colors. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Black or white, whichever reads better on the given background. */
export function contrastText(background: string): '000000' | 'ffffff' {
  return contrastRatio(background, '000000') >= contrastRatio(background, 'ffffff')
    ? '000000'
    : 'ffffff';
}

// CSS variables set by each field. Text sets both text variables because
// the page uses --color-primary and --color-text for the same color.
const CSS_VARS: Record<keyof Theme, string[]> = {
  accent: ['--color-accent'],
  accentText: ['--color-accent-text'],
  bg: ['--color-background'],
  surface: ['--color-surface'],
  text: ['--color-primary', '--color-text'],
  muted: ['--color-text-muted'],
};

/**
 * CSS declarations for :root, or '' for an empty theme.
 * Values come only from validated hex, so no raw input reaches the CSS.
 */
export function themeCss(theme: Partial<Theme>): string {
  const valid = parseTheme(toQuery(theme));
  // Pick readable text for an accent that has no explicit text color.
  if (valid.accent && !valid.accentText) {
    valid.accentText = contrastText(valid.accent);
  }
  const lines: string[] = [];
  for (const field of Object.keys(CSS_VARS) as Array<keyof Theme>) {
    const value = valid[field];
    if (value) {
      for (const name of CSS_VARS[field]) lines.push(`${name}: #${value};`);
    }
  }
  // Border and hover are fixed grays by default. Mix them from the theme
  // so they stay visible on custom backgrounds.
  if (valid.text || valid.surface) {
    lines.push(
      '--color-border: color-mix(in srgb, var(--color-text) 12%, var(--color-surface));',
      '--color-hover: color-mix(in srgb, var(--color-text) 5%, var(--color-surface));'
    );
  }
  return lines.length ? `:root {\n  ${lines.join('\n  ')}\n}` : '';
}

/** Query string of validated values, like '&accent=ff6b6b', or ''. */
export function themeQuery(theme: Partial<Theme>): string {
  const valid = parseTheme(toQuery(theme));
  return QUERY_KEYS.filter(([field]) => valid[field])
    .map(([field, key]) => `&${key}=${valid[field]}`)
    .join('');
}

// Re-validate a theme object by mapping it back to query keys. This keeps
// the output functions safe even if a caller passes an unchecked object.
function toQuery(theme: Partial<Theme>): Record<string, string | undefined> {
  const query: Record<string, string | undefined> = {};
  for (const [field, key] of QUERY_KEYS) query[key] = theme[field];
  return query;
}
