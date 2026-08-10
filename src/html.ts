/**
 * Shared HTML helpers.
 */

/**
 * Escape a value for safe interpolation into HTML.
 *
 * Note: not yet applied across all templates (a later pass does that).
 */
export function escapeHtml(value: unknown): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
