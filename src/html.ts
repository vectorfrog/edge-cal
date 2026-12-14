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

/**
 * Marks the document when the page runs in an iframe. It goes in <head> so
 * the class is set before the body renders and the back link never flashes.
 */
export const EMBED_SCRIPT =
  "<script>if (window.parent !== window) document.documentElement.classList.add('is-embedded');</script>";

/**
 * Hides the back link in an iframe. The link goes to this worker's home page,
 * which would load in the frame and take the guest away from the host site.
 */
export const EMBED_CSS = '.is-embedded .back-link { display: none !important; }';
