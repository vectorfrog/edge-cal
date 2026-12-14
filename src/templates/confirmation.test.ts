import { describe, it, expect } from 'vitest';
import { confirmationPage } from './confirmation';

const ID = '123e4567-e89b-42d3-a456-426614174000';

describe('confirmationPage', () => {
  it('keeps the default look without a theme', () => {
    const html = confirmationPage(ID);
    expect(html).toContain('--color-accent-strong: #059669;');
    expect(html).toContain('--color-link: #3b82f6;');
    expect(html).toContain('--color-box-bg: #f3f4f6;');
    expect(html.match(/:root\s*{/g)).toHaveLength(1);
    expect(html).not.toContain('--color-accent:');
  });

  it('applies accent, background, text and surface', () => {
    const html = confirmationPage(ID, {
      accent: 'ff6b6b', bg: 'f6f3ec', surface: 'ffffff', text: '0b1f33',
    });
    expect(html).toContain('--color-accent: #ff6b6b;');
    expect(html).toContain('--color-accent-strong: color-mix');
    expect(html).toContain('--color-link: var(--color-text);');
    expect(html).toContain('--color-box-bg: var(--color-surface);');
    expect(html).toContain('body { background: var(--color-background)');
  });

  it('uses the text color for the heading when there is no accent', () => {
    const html = confirmationPage(ID, { text: '0b1f33' });
    expect(html).toContain('--color-accent-strong: var(--color-text);');
  });

  it('drops an unchecked bad value', () => {
    const html = confirmationPage(ID, { accent: 'red;}body{display:none' });
    expect(html).not.toContain('display:none');
    expect(html).not.toContain('--color-accent:');
  });

  it('themes the unknown-booking page too', () => {
    expect(confirmationPage(null, { bg: 'f6f3ec' })).toContain('--color-background: #f6f3ec;');
  });
});

describe('confirmationPage back link in an iframe', () => {
  it('hides the back link when embedded, for a known and an unknown booking', () => {
    for (const html of [confirmationPage(ID), confirmationPage(null)]) {
      const head = html.slice(html.indexOf('<head>'), html.indexOf('</head>'));
      expect(head).toContain("document.documentElement.classList.add('is-embedded')");
      expect(head).toContain('.is-embedded .back-link { display: none !important; }');
      expect(html).toContain('<a href="/" class="back-link">');
    }
  });
});
