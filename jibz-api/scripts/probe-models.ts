/** Checks which Gemini models answer right now with your key: npx tsx scripts/probe-models.ts [model ...] */
import { GoogleGenAI } from "@google/genai";

try { (process as unknown as { loadEnvFile: (p: string) => void }).loadEnvFile(".env"); } catch { /* optional */ }
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY ?? "" });
const models = process.argv.slice(2).length ? process.argv.slice(2) : ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"];
for (const model of models) {
  const t = Date.now();
  try {
    const r = await ai.models.generateContent({ model, contents: "Reply with the single word OK." });
    console.log(`${model}: OK (${Date.now() - t} ms) → ${r.text?.trim().slice(0, 20)}`);
  } catch (e) {
    const raw = String((e as Error).message);
    let detail = raw.slice(0, 160);
    try {
      const j = JSON.parse(raw) as { error: { code: number; message: string; details?: { violations?: { quotaId?: string; quotaValue?: string }[]; retryDelay?: string }[] } };
      const v = j.error.details?.flatMap((d) => d.violations ?? []).map((x) => `${x.quotaId} (limit ${x.quotaValue})`).join("; ");
      const retry = j.error.details?.find((d) => d.retryDelay)?.retryDelay;
      detail = `${j.error.code} ${j.error.message.split("\n")[0]}${v ? ` | quota: ${v}` : ""}${retry ? ` | retry in ${retry}` : ""}`;
    } catch { /* not JSON */ }
    console.log(`${model}: FAILED (${Date.now() - t} ms) → ${detail}`);
  }
}
