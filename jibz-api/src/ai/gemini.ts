import { ApiError, GoogleGenAI, type Content, type Part } from "@google/genai";
import { AIUnavailableError, type AIProvider, type ChatMessage, type GenerateRequest, type GenerateResult } from "./types.js";

const RETRYABLE = new Set([500, 502, 503, 504]);
/** Time kept back for each fallback model still to be tried. */
const RESERVE_MS = 7_000;
/** Google's documented placeholder for function calls produced by a different model (no real thought signature). */
const FOREIGN_SIGNATURE = "skip_thought_signature_validator";

interface RawTurn { model: string; content: Content }

/** Models that recently failed are skipped until their cooldown ends (per server instance). */
const cooldownUntil = new Map<string, number>();
function retryDelayMs(message: string): number | undefined {
  const m = message.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
  return m ? Math.min(Number(m[1]) * 1000, 10 * 60_000) : undefined;
}
export function resetCooldownsForTests() { cooldownUntil.clear(); }

function toContents(messages: ChatMessage[], model: string): Content[] {
  return messages.map((m) => {
    const raw = m.providerRaw as RawTurn | undefined;
    if (m.role === "assistant" && raw?.content && raw.model === model) return raw.content;
    const parts: Part[] = m.parts.map((p) => {
      if (p.type === "text") return { text: p.text };
      if (p.type === "tool_call") return { functionCall: { id: p.id, name: p.name, args: p.args }, thoughtSignature: FOREIGN_SIGNATURE };
      return { functionResponse: { id: p.id, name: p.name, response: { result: p.result } } };
    });
    return { role: m.role === "assistant" ? "model" : "user", parts };
  });
}

/**
 * Gemini with automatic failover: the primary model gets two attempts on transient errors; on overload (503) or
 * quota/rate limit (429) the next model in the list is tried. A timeout moves on at once: retrying a slow model would
 * use up budgetMs, which caps the total time, before the fallbacks get a turn.
 */
export class GeminiProvider implements AIProvider {
  readonly name = "gemini";
  private client: GoogleGenAI;
  private models: string[];
  constructor(apiKey: string, readonly model: string, private timeoutMs: number, fallbackModels: string[] = [], private budgetMs = 45_000) {
    if (!apiKey) throw new AIUnavailableError("GEMINI_API_KEY is not configured", "config");
    this.client = new GoogleGenAI({ apiKey });
    this.models = [...new Set([model, ...fallbackModels])];
  }

  async generate(req: GenerateRequest): Promise<GenerateResult> {
    const deadline = Date.now() + this.budgetMs;
    const errors: { model: string; status?: number; message: string }[] = [];

    const now = Date.now();
    const ready = this.models.filter((m) => (cooldownUntil.get(m) ?? 0) <= now);
    const order = ready.length ? ready : [this.models.at(-1)!];
    for (const [i, model] of order.entries()) {
      const attempts = i === 0 && model === this.models[0] ? 2 : 1;
      for (let attempt = 0; attempt < attempts; attempt++) {
        const remaining = deadline - Date.now();
        if (remaining < 3000) return this.fail(errors);
        try {
          const result = await this.call(model, req, Math.min(this.timeoutMs, Math.max(3000, remaining - RESERVE_MS * (order.length - 1 - i))));
          cooldownUntil.delete(model);
          return result;
        } catch (e) {
          if (e instanceof AIUnavailableError) throw e;
          const status = e instanceof ApiError ? e.status : undefined;
          const timeout = (e as Error)?.name === "TimeoutError" || (e as Error)?.name === "AbortError";
          const message = String((e as Error)?.message ?? e);
          errors.push({ model, status, message: message.slice(0, 300) });
          if (status === 429) cooldownUntil.set(model, Date.now() + (retryDelayMs(message) ?? 60_000));
          else if (status === 404) cooldownUntil.set(model, Date.now() + 60 * 60_000);
          else if (status === 503 || timeout) cooldownUntil.set(model, Date.now() + 30_000);
          if (status === 400 || status === 401 || status === 403) return this.fail(errors);
          if (status === 404 || status === 429 || timeout) break; // model missing, out of quota or too slow → next model
          if (!(timeout || (status && RETRYABLE.has(status)))) return this.fail(errors);
          if (attempt + 1 < attempts) await new Promise((r) => setTimeout(r, 700 + Math.random() * 400));
        }
      }
      if (i + 1 < order.length) console.warn(`[gemini] ${model} unavailable (${errors.at(-1)?.status ?? "timeout"}), trying ${order[i + 1]}`);
    }
    return this.fail(errors);
  }

  private async call(model: string, req: GenerateRequest, timeoutMs: number): Promise<GenerateResult> {
    const res = await this.client.models.generateContent({
      model,
      contents: toContents(req.messages, model),
      config: {
        systemInstruction: req.system,
        temperature: req.temperature ?? 0.4,
        tools: req.tools.length ? [{ functionDeclarations: req.tools.map((t) => ({ name: t.name, description: t.description, parametersJsonSchema: t.parameters })) }] : undefined,
        abortSignal: AbortSignal.timeout(timeoutMs),
      },
    });
    const cand = res.candidates?.[0];
    if (!cand?.content?.parts?.length) {
      const reason = res.promptFeedback?.blockReason ?? cand?.finishReason ?? "empty response";
      throw new AIUnavailableError(`Gemini returned no content (${reason})`, "blocked");
    }
    const parts: GenerateResult["parts"] = [];
    for (const p of cand.content.parts) {
      if (p.thought) continue;
      if (p.functionCall?.name) parts.push({ type: "tool_call", id: p.functionCall.id, name: p.functionCall.name, args: (p.functionCall.args ?? {}) as Record<string, unknown> });
      else if (p.text) parts.push({ type: "text", text: p.text });
    }
    const u = res.usageMetadata;
    const raw: RawTurn = { model, content: { role: "model", parts: cand.content.parts } };
    return {
      parts,
      providerRaw: raw,
      model,
      usage: { inputTokens: u?.promptTokenCount, outputTokens: u?.candidatesTokenCount, totalTokens: u?.totalTokenCount },
    };
  }

  private fail(errors: { model: string; status?: number; message: string }[]): never {
    const summary = errors.map((e) => `${e.model}: ${e.status ?? "timeout"}`).join(", ") || "no attempt made";
    const last = errors.at(-1);
    if (errors.length && errors.every((e) => e.status === 429)) throw new AIUnavailableError(`Gemini quota or rate limit reached (${summary})`, "quota");
    if (last && (last.status === 400 || last.status === 401 || last.status === 403)) throw new AIUnavailableError(`Gemini request rejected (${summary}): ${last.message}`, "config");
    throw new AIUnavailableError(`Gemini unavailable (${summary})`, "unavailable");
  }
}
