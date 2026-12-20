/**
 * Plain-text output options for the export panel: trailing-space trimming, line endings and an
 * optional Markdown / Discord code block. Pure functions, no DOM.
 */
export interface TextFormatOptions {
  /** Remove spaces at the end of every line (smaller, same look). */
  trimRight: boolean;
  /** Wrap in a ``` code block so chat apps keep the monospace layout. */
  codeBlock: boolean;
  lineEnding: '\n' | '\r\n';
}

export const DEFAULT_TEXT_FORMAT: TextFormatOptions = { trimRight: true, codeBlock: false, lineEnding: '\n' };

export function formatText(lines: readonly string[], o: TextFormatOptions): string {
  const body = o.trimRight ? lines.map((l) => l.replace(/[ \u3000]+$/u, '')) : [...lines];
  const all = o.codeBlock ? ['```', ...body, '```'] : body;
  return all.join(o.lineEnding);
}

/** Characters as most sites count them (Unicode code points, line breaks included). */
export function countChars(text: string): number {
  let n = 0;
  for (const _ of text) n++;
  return n;
}

/** Discord's message limit — the most common place ASCII art gets pasted. */
export const DISCORD_LIMIT = 2000;
