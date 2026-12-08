/**
 * Characters a terminal may act on: the C0, DEL and C1 controls, the line and paragraph separators,
 * and the bidirectional controls that reorder text.
 */
const UNSAFE = /[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]/gu;

/** Replaces unsafe characters with their visible \uXXXX form. */
export function escapeControls(text: string): string {
  return text.replace(
    UNSAFE,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

/**
 * `JSON.stringify` with the output safe to write to a terminal. It escapes the characters that
 * `JSON.stringify` leaves raw, so parsing the result still yields the original value.
 */
export function safeStringify(value: unknown): string {
  return escapeControls(JSON.stringify(value));
}
