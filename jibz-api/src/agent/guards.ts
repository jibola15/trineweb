/**
 * Output checks applied to every reply. The prompt is the first line of defence; these catch slips:
 *  - UN numbers the customer never mentioned (possible invented classification)
 *  - money amounts (possible invented prices)
 */
const UN_RE = /\b(?:UN|NA|ID)\s?(\d{4})\b/gi;
const MONEY_RE = /(?:[₦£$€]\s?\d[\d,]*(?:\.\d+)?|\b\d[\d,]*(?:\.\d+)?\s?(?:NGN|USD|GBP|EUR|naira|dollars|pounds)\b|\b(?:NGN|USD|GBP|EUR)\s?\d[\d,]*)/i;

export interface GuardResult { text: string; flags: string[] }

export function guardReply(reply: string, customerText: string): GuardResult {
  const flags: string[] = [];
  let text = reply;
  const known = new Set([...customerText.matchAll(UN_RE)].map((m) => m[1]));
  const unverified = [...reply.matchAll(UN_RE)].map((m) => m[1]).filter((n) => !known.has(n));
  if (unverified.length) {
    flags.push(`unverified_un_numbers:${[...new Set(unverified)].join(",")}`);
    text += "\n\n_Note: any UN number mentioned here is not a classification. A Trine DG specialist must confirm the correct identification before shipment._";
  }
  if (MONEY_RE.test(reply) && !MONEY_RE.test(customerText)) {
    flags.push("money_amount");
    text += "\n\n_Note: Jibz cannot provide prices. Any figure above is not a quote — the Trine team will send a formal quotation._";
  }
  return { text, flags };
}

/** Pulls a trailing "[[options: a | b | c]]" line off the reply. */
export function extractOptions(reply: string): { text: string; options: string[] } {
  const m = reply.match(/\[\[\s*options\s*:\s*([^\]]+)\]\]\s*$/i);
  if (!m) return { text: reply.trim(), options: [] };
  const options = m[1]!.split("|").map((s) => s.trim()).filter((s) => s && s.length <= 60).slice(0, 4);
  return { text: reply.slice(0, m.index).trim(), options };
}
