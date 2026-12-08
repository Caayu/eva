/**
 * Characters that `JSON.stringify` leaves raw although a terminal may act on them: DEL and the C1
 * controls, the line and paragraph separators, and the bidirectional controls that reorder text.
 */
const UNSAFE = /[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]/gu;

/**
 * `JSON.stringify` with the output safe to write to a terminal. The result is equivalent JSON:
 * parsing it yields the original value.
 */
export function safeStringify(value: unknown): string {
  return JSON.stringify(value).replace(
    UNSAFE,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}
