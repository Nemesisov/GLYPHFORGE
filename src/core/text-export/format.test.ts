import { describe, expect, it } from 'vitest';
import { countChars, DEFAULT_TEXT_FORMAT, formatText } from './format';

const lines = ['ab  ', ' c ', '   '];

describe('formatText', () => {
  it('trims trailing spaces by default and joins with LF', () => {
    expect(formatText(lines, DEFAULT_TEXT_FORMAT)).toBe('ab\n c\n');
  });

  it('keeps lines untouched without trimming, with CRLF', () => {
    expect(formatText(lines, { trimRight: false, codeBlock: false, lineEnding: '\r\n' })).toBe(
      'ab  \r\n c \r\n   ',
    );
  });

  it('wraps in a code block', () => {
    expect(formatText(['x'], { ...DEFAULT_TEXT_FORMAT, codeBlock: true })).toBe('```\nx\n```');
  });

  it('keeps leading spaces (they carry the picture)', () => {
    expect(formatText(['  x'], DEFAULT_TEXT_FORMAT)).toBe('  x');
  });
});

describe('countChars', () => {
  it('counts code points, not UTF-16 units', () => {
    expect(countChars('⣿⣿')).toBe(2);
    expect(countChars('𝔸')).toBe(1);
    expect(countChars('a\nb')).toBe(3);
  });
});
