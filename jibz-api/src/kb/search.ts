import type { Region } from "../config.js";
import { KB, type KbCategory, type KbEntry } from "./content.js";

const STOP = new Set("a an and are as at be by can do does for from have how i in is it me my of on or our please the to us we what when where which who why will with you your".split(" "));

export function tokenize(s: string): string[] {
  return s.toLowerCase().replace(/[’']/g, "").split(/[^a-z0-9.]+/).map((t) => t.replace(/^\.+|\.+$/g, ""))
    .filter((t) => t.length > 1 && !STOP.has(t)).map(stem);
}
const stem = (t: string) => (t.length > 4 ? t.replace(/(ies|es|s|ing|ed)$/, "") : t);

interface Indexed { entry: KbEntry; tf: Map<string, number>; len: number; tagTokens: Set<string>; titleTokens: Set<string> }
const index: Indexed[] = KB.map((entry) => {
  const toks = tokenize(`${entry.title} ${entry.tags.join(" ")} ${entry.body}`);
  const tf = new Map<string, number>();
  for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1);
  return { entry, tf, len: toks.length, tagTokens: new Set(tokenize(entry.tags.join(" "))), titleTokens: new Set(tokenize(entry.title)) };
});
const avgLen = index.reduce((s, d) => s + d.len, 0) / index.length;
const df = new Map<string, number>();
for (const d of index) for (const t of d.tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);

/** BM25 ranking with boosts for tag and title hits. Region-specific entries are kept only for the visitor's region. */
export function searchKb(query: string, region: Region, opts: { category?: KbCategory; limit?: number } = {}) {
  const q = [...new Set(tokenize(query))];
  const N = index.length, k1 = 1.4, b = 0.75;
  return index
    .filter((d) => (d.entry.region === "all" || d.entry.region === region) && (!opts.category || d.entry.category === opts.category))
    .map((d) => {
      let score = 0;
      for (const t of q) {
        const f = d.tf.get(t) ?? 0;
        if (!f) continue;
        const idf = Math.log(1 + (N - (df.get(t) ?? 0) + 0.5) / ((df.get(t) ?? 0) + 0.5));
        score += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * d.len) / avgLen)));
        if (d.tagTokens.has(t)) score += 1.5;
        if (d.titleTokens.has(t)) score += 1;
      }
      return { d, score };
    })
    .filter((r) => r.score > 0)
    .sort((a, b2) => b2.score - a.score)
    .slice(0, opts.limit ?? 4)
    .map(({ d }) => d.entry);
}
