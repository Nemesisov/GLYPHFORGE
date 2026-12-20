/**
 * All user-facing strings of GLYPHFORGE (English).
 * Rule: no UI text is hardcoded in components — add it here.
 * Another language = another file implementing the same `Strings` type.
 */
export const en = {
  app: {
    name: 'GLYPHFORGE',
    tagline: 'GPU ASCII art studio',
  },
} as const;

/** Widen literal types so other languages can provide different text. */
type Widen<T> = T extends string
  ? string
  : T extends (...args: infer A) => string
    ? (...args: A) => string
    : { [K in keyof T]: Widen<T[K]> };

export type Strings = Widen<typeof en>;
