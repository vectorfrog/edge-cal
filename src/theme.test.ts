import { describe, it, expect } from 'vitest';
import { parseTheme, themeCss, themeQuery, contrastText, luminance } from './theme';

const BAD = [
  'red',
  '#ff0000',
  'fff',
  'ff6b6bb',
  'ff6b6b;}body{display:none',
  '</style><script>alert(1)</script>',
  '',
];

describe('parseTheme', () => {
  it('keeps valid 6-digit hex', () => {
    expect(parseTheme({ accent: 'ff6b6b', bg: 'f6f3ec' })).toEqual({
      accent: 'ff6b6b',
      bg: 'f6f3ec',
    });
  });

  it('lower-cases upper-case hex', () => {
    expect(parseTheme({ accent: 'FF6B6B' })).toEqual({ accent: 'ff6b6b' });
  });

  it('maps accent_text to accentText', () => {
    expect(parseTheme({ accent_text: '0B1F33' })).toEqual({ accentText: '0b1f33' });
  });

  it.each(BAD)('drops bad value %j', (value) => {
    expect(parseTheme({ accent: value, text: value })).toEqual({});
  });

  it('ignores unknown keys and undefined values', () => {
    expect(parseTheme({ color: 'ff6b6b', accent: undefined })).toEqual({});
  });
});

describe('contrastText', () => {
  it('gives black on ff6b6b', () => {
    expect(contrastText('ff6b6b')).toBe('000000');
  });
  it('gives black on the default emerald 10b981', () => {
    expect(contrastText('10b981')).toBe('000000');
  });
  it('gives white on a dark accent', () => {
    expect(contrastText('0b1f33')).toBe('ffffff');
  });
  it('computes luminance of black and white', () => {
    expect(luminance('000000')).toBe(0);
    expect(luminance('ffffff')).toBeCloseTo(1, 5);
  });
});

describe('themeCss', () => {
  it('returns an empty string for an empty theme', () => {
    expect(themeCss({})).toBe('');
  });

  it('writes validated values with a # and sets both text variables', () => {
    const css = themeCss({ accent: 'ff6b6b', accentText: '0b1f33', text: '0b1f33' });
    expect(css).toContain('--color-accent: #ff6b6b;');
    expect(css).toContain('--color-accent-text: #0b1f33;');
    expect(css).toContain('--color-primary: #0b1f33;');
    expect(css).toContain('--color-text: #0b1f33;');
  });

  it('derives accent text when only accent is set', () => {
    expect(themeCss({ accent: 'ff6b6b' })).toContain('--color-accent-text: #000000;');
  });

  it('mixes border and hover when text or surface is set', () => {
    expect(themeCss({ surface: 'ffffff' })).toContain('--color-border: color-mix');
    expect(themeCss({ accent: 'ff6b6b' })).not.toContain('--color-border');
  });

  it('never emits a raw value, even from an unchecked object', () => {
    const css = themeCss({
      accent: 'ff6b6b;}body{display:none',
      bg: '</style><script>alert(1)</script>',
    });
    expect(css).toBe('');
  });
});

describe('themeQuery', () => {
  it('returns an empty string for an empty theme', () => {
    expect(themeQuery({})).toBe('');
  });

  it('builds a leading-ampersand query in fixed order', () => {
    expect(themeQuery({ bg: 'F6F3EC', accent: 'ff6b6b' })).toBe('&accent=ff6b6b&bg=f6f3ec');
  });

  it('drops bad values', () => {
    expect(themeQuery({ accent: 'red', muted: '5a6573' })).toBe('&muted=5a6573');
  });
});
