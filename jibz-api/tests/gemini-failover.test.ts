import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@google/genai";
import { GeminiProvider, resetCooldownsForTests } from "../src/ai/gemini.js";

const calls: string[] = [];
let behaviour: Record<string, () => unknown> = {};
const ok = (text: string) => () => ({ candidates: [{ content: { role: "model", parts: [{ text }] } }], usageMetadata: { totalTokenCount: 3 } });
const err = (status: number) => () => { throw new ApiError({ status, message: `{"error":{"code":${status}}}` }); };

function provider() {
  const p = new GeminiProvider("key", "primary", 5000, ["backup", "lite"]);
  (p as unknown as { client: unknown }).client = { models: { generateContent: vi.fn(async ({ model }: { model: string }) => { calls.push(model); return behaviour[model]!(); }) } };
  return p;
}
const req = { system: "s", messages: [{ role: "user" as const, parts: [{ type: "text" as const, text: "hi" }] }], tools: [] };

describe("Gemini failover", () => {
  beforeEach(() => { calls.length = 0; resetCooldownsForTests(); });

  it("uses the primary model when it works", async () => {
    behaviour = { primary: ok("A") };
    const r = await provider().generate(req);
    expect(r.model).toBe("primary");
    expect(calls).toEqual(["primary"]);
  });

  it("moves to the backup on quota exhaustion, then skips the primary while it cools down", async () => {
    behaviour = { primary: err(429), backup: ok("B"), lite: ok("C") };
    const p = provider();
    expect((await p.generate(req)).model).toBe("backup");
    expect(calls).toEqual(["primary", "backup"]);
    calls.length = 0;
    expect((await p.generate(req)).model).toBe("backup");
    expect(calls).toEqual(["backup"]);
  });

  it("retries the primary once on overload, then fails over", async () => {
    behaviour = { primary: err(503), backup: err(503), lite: ok("C") };
    const r = await provider().generate(req);
    expect(r.model).toBe("lite");
    expect(calls).toEqual(["primary", "primary", "backup", "lite"]);
  });

  it("reports quota when every model is over quota", async () => {
    behaviour = { primary: err(429), backup: err(429), lite: err(429) };
    await expect(provider().generate(req)).rejects.toMatchObject({ kind: "quota" });
  });

  it("does not fail over on a bad request (configuration problem)", async () => {
    behaviour = { primary: err(400), backup: ok("B") };
    await expect(provider().generate(req)).rejects.toMatchObject({ kind: "config" });
    expect(calls).toEqual(["primary"]);
  });
});
