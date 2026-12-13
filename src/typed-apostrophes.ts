/**
 * The apostrophe a telephone actually types.
 *
 * A phone keyboard turns `'` into `’` as you type — iOS does it by default,
 * and so do several Android keyboards — so the words that arrive here are
 * "can’t", "that’s" and "I’m", not the straight-quoted forms every pattern in
 * this codebase was written with. A pattern spelled `can'?t` does not match
 * `can’t`: the `'?` is an optional STRAIGHT quote, and a curly one is a
 * different character altogether.
 *
 * Measured, and it was not theoretical:
 *
 *   • "I can’t take it" CLAIMED the job, because the guard that reads a
 *     refusal is spelled with a straight apostrophe and saw none.
 *   • "that’s all" and "I’m done" did not end a shop. The customer said the
 *     one thing the basket waits for and the basket sat there.
 *
 * So the text is straightened once, where it comes in, and every pattern
 * behind it can keep being written the readable way.
 */
const CURLY = /[\u2018\u2019\u02BC\u0060\u00B4]/g;

export function straighten(text: string): string {
  return String(text ?? '').replace(CURLY, "'");
}
