/** Formatting shared by the UI and the balance lab's report. Pure: no DOM. */

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Escapes text for use in HTML content and double-quoted attributes. */
export const esc = (s: string) => s.replace(/[&<>"]/g, (c) => HTML_ESCAPES[c]!);

/** Money as shown to the Player: "$12,345", "−$800". */
export const money = (n: number) => `${n < 0 ? '−' : ''}$${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
