/** A complete, bounded rendering of a JSON tool input. Never use a partial preview as approval input. */
export function reviewInput(value: unknown): string | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  try {
    // Make direction overrides, zero-width characters and the BOM literal in the review.
    const text = JSON.stringify(value, null, 2).replace(/[\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
    return Buffer.byteLength(text) <= 4096 ? text : undefined;
  } catch {
    return undefined;
  }
}
